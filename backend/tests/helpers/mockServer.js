const fs = require('fs');
const path = require('path');

/**
 * Sets up request interception for Puppeteer to serve local HTML fixtures.
 * @param {Page} page - Puppeteer page object
 * @param {Object} fixtureMap - Map of URL patterns to fixture filenames
 */
async function setupMockServer(page, fixtureMap) {
    await page.setRequestInterception(true);

    page.on('request', async (request) => {
        const url = request.url();

        // Check if URL matches any fixture pattern
        const matchedPattern = Object.keys(fixtureMap).find(pattern => url.includes(pattern));

        if (matchedPattern) {
            const fixturePath = path.join(__dirname, '../fixtures/html', fixtureMap[matchedPattern]);

            try {
                if (fs.existsSync(fixturePath)) {
                    const content = fs.readFileSync(fixturePath, 'utf8');
                    await request.respond({
                        status: 200,
                        contentType: 'text/html',
                        body: content
                    });
                    return;
                } else {
                    console.warn(`Fixture not found: ${fixturePath}`);
                }
            } catch (error) {
                console.error(`Error serving fixture for ${url}:`, error);
            }
        }

        // Block other resource types to speed up tests and ensure offline mode
        const resourceType = request.resourceType();
        if (['image', 'stylesheet', 'font', 'media'].includes(resourceType)) {
            await request.abort();
        } else {
            // For other requests (like scripts or unknown URLs), we can either continue or abort.
            // To be strictly offline, we should probably abort or mock them too.
            // But for now, let's continue if it's not a resource we blocked, 
            // assuming the test only navigates to mocked URLs.
            await request.continue();
        }
    });
}

module.exports = { setupMockServer };
