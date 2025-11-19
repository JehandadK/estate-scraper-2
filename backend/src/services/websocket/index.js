const crypto = require('crypto');
const { Logger, addListener } = require('../../utils/logger');

const logger = new Logger('WEBSOCKET');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const clients = new Set();
let initialized = false;

function createFrame(payload, opcode = 0x1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const length = data.length;

  let headerLength = 2;
  if (length >= 126 && length < 65536) {
    headerLength += 2;
  } else if (length >= 65536) {
    headerLength += 8;
  }

  const frame = Buffer.allocUnsafe(headerLength + length);
  frame[0] = 0x80 | opcode; // FIN bit + opcode

  if (length < 126) {
    frame[1] = length;
  } else if (length < 65536) {
    frame[1] = 126;
    frame.writeUInt16BE(length, 2);
  } else {
    frame[1] = 127;
    frame.writeBigUInt64BE(BigInt(length), 2);
  }

  data.copy(frame, headerLength);
  return frame;
}

function send(socket, payload, opcode = 0x1) {
  try {
    const frame = createFrame(payload, opcode);
    socket.write(frame);
  } catch (error) {
    logger.warn('Failed to send WebSocket frame', { error: error.message });
    clients.delete(socket);
  }
}

function parseFrame(buffer) {
  const firstByte = buffer[0];
  const opcode = firstByte & 0x0f;

  const secondByte = buffer[1];
  const masked = (secondByte & 0x80) === 0x80;
  let payloadLength = secondByte & 0x7f;
  let offset = 2;

  if (payloadLength === 126) {
    payloadLength = buffer.readUInt16BE(offset);
    offset += 2;
  } else if (payloadLength === 127) {
    payloadLength = Number(buffer.readBigUInt64BE(offset));
    offset += 8;
  }

  let maskingKey = null;
  if (masked) {
    maskingKey = buffer.slice(offset, offset + 4);
    offset += 4;
  }

  let payload = buffer.slice(offset, offset + payloadLength);

  if (masked && payloadLength > 0) {
    const unmasked = Buffer.allocUnsafe(payloadLength);
    for (let i = 0; i < payloadLength; i += 1) {
      unmasked[i] = payload[i] ^ maskingKey[i % 4];
    }
    payload = unmasked;
  }

  return { opcode, payload };
}

function handleSocketData(socket, buffer) {
  const frame = parseFrame(buffer);

  switch (frame.opcode) {
    case 0x8: // Close
      socket.end();
      clients.delete(socket);
      break;
    case 0x9: // Ping
      send(socket, frame.payload, 0xA); // Pong
      break;
    case 0x1: // Text frame
      // Client messages are optional; acknowledge receipt for debugging
      logger.debug('Received WebSocket message', {
        payload: frame.payload.toString()
      });
      break;
    default:
      // Ignore binary or continuation frames for now
      break;
  }
}

function broadcast(type, data = {}) {
  if (!clients.size) {
    return;
  }

  const message = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    ...data
  });

  for (const client of clients) {
    send(client, message);
  }
}

function registerLogStreaming() {
  addListener((entry) => {
    broadcast('log', entry);
  });
}

function initializeWebSocketServer(server) {
  if (initialized) {
    return;
  }

  server.on('upgrade', (request, socket, head) => {
    const { headers } = request;
    const url = new URL(request.url, `http://${headers.host}`);

    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const key = headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const acceptKey = crypto
      .createHash('sha1')
      .update(key + GUID)
      .digest('base64');

    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`
    ];

    socket.write(`${responseHeaders.join('\r\n')}\r\n\r\n`);

    clients.add(socket);
    logger.info('WebSocket client connected', { totalClients: clients.size });

    send(socket, JSON.stringify({
      type: 'log',
      level: 'info',
      message: 'WebSocket connection established',
      module: 'WEBSOCKET',
      timestamp: new Date().toISOString(),
      meta: {}
    }));

    socket.on('data', (buffer) => handleSocketData(socket, buffer));
    socket.on('end', () => {
      clients.delete(socket);
      logger.info('WebSocket client disconnected', { totalClients: clients.size });
    });
    socket.on('close', () => {
      clients.delete(socket);
      logger.info('WebSocket client closed', { totalClients: clients.size });
    });
    socket.on('error', (error) => {
      clients.delete(socket);
      logger.warn('WebSocket client error', { error: error.message });
    });
  });

  registerLogStreaming();
  initialized = true;
  logger.info('WebSocket server initialized');
}

function shutdownWebSocketServer() {
  for (const socket of clients) {
    try {
      send(socket, JSON.stringify({
        type: 'log',
        level: 'info',
        message: 'Server shutting down',
        module: 'WEBSOCKET',
        timestamp: new Date().toISOString(),
        meta: {}
      }));
      socket.end();
    } catch (error) {
      // swallow errors during shutdown
    }
  }
  clients.clear();
}

module.exports = {
  initializeWebSocketServer,
  shutdownWebSocketServer,
  broadcast
};
