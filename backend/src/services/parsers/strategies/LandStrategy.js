const PropertyStrategy = require('./PropertyStrategy');

class LandStrategy extends PropertyStrategy {
    matches(url) {
        return url.includes('/tochi/');
    }

    getSelectors() {
        const baseSelectors = super.getSelectors();
        return {
            ...baseSelectors,
            // Land specific selectors if any
            // For land, 'area' usually refers to land area
        };
    }

    processListItem(rawItem) {
        // Use NiftyParser's extraction methods via this.parser
        const cleaned = this.parser.cleanPropertyData(rawItem);
        if (cleaned) {
            cleaned.propertyType = 'land';
        }
        return cleaned;
    }

    processDetail(rawDetail) {
        const details = { ...rawDetail };

        // Ensure area is treated as land area
        if (details.area) {
            const areaData = this.parser.extractArea(details.area);
            details.area = {
                land: areaData
            };
        }

        details.propertyType = 'land';
        return details;
    }
}

module.exports = LandStrategy;

