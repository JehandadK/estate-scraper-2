const fs = require('fs');
const path = require('path');

const fixturesDir = path.join(__dirname, '../tests/fixtures/html');

if (!fs.existsSync(fixturesDir)) {
    fs.mkdirSync(fixturesDir, { recursive: true });
}

const urls = {
    'nifty_land_list.html': 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/',
    'nifty_land_detail.html': 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/detail_2af8b5d8fa2a38f2a7caae06fa458c61/',
    'nifty_old_house_list.html': 'https://myhome.nifty.com/chuko-ikkodate/saitama/sokashi_ct/',
    'nifty_old_house_detail.html': 'https://myhome.nifty.com/chuko-ikkodate/saitama/sokashi_ct/detail_2ae1775f194b31fa854130f64ea5f0c5/',
    'nifty_new_house_list.html': 'https://myhome.nifty.com/shinchiku-ikkodate/saitama/sokashi_ct/',
    'nifty_new_house_detail.html': 'https://myhome.nifty.com/shinchiku-ikkodate/saitama/sokashi_ct/detail_2a779c22db9931c88f2ce1c2a3dec510/'
};

(async () => {
    for (const [filename, url] of Object.entries(urls)) {
        console.log(`Fetching ${url}...`);
        try {
            const response = await fetch(url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                    'Accept-Language': 'ja-JP,ja;q=0.9,en;q=0.8'
                }
            });

            if (!response.ok) {
                console.error(`Failed to load ${url}: ${response.status} ${response.statusText}`);
                continue;
            }

            const content = await response.text();
            fs.writeFileSync(path.join(fixturesDir, filename), content);
            console.log(`Saved to ${filename} (${content.length} bytes)`);

            // Be nice to the server
            await new Promise(r => setTimeout(r, 2000));
        } catch (error) {
            console.error(`Failed to fetch ${url}:`, error.message);
        }
    }
})();
