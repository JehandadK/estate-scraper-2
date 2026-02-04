const PropertyStrategy = require('./PropertyStrategy');

class OldHouseStrategy extends PropertyStrategy {
    matches(url) {
        return url.includes('/chuko-ikkodate/');
    }

    getSelectors() {
        const baseSelectors = super.getSelectors();
        return {
            ...baseSelectors,
            // Old House specific selectors
            // Example: layout might be important
            layout: '.madori',
        };
    }

    processListItem(rawItem) {
        const cleaned = this.parser.cleanPropertyData(rawItem);
        if (cleaned) {
            cleaned.propertyType = 'used_house';
        }
        return cleaned;
    }

    processDetail(rawDetail) {
        const details = { ...rawDetail };

        // Ensure area is parsed correctly (might have land and building area)
        if (details.area) {
            // Nifty usually puts land area in .menseki for houses too, or splits them
            // We might need more complex parsing here if the text contains both
            // For now, use the generic extractor
            const areaData = this.parser.extractArea(details.area);
            details.area = {
                land: areaData, // Assumption, might need refinement
                // building: ... 
            };
        }

        details.propertyType = 'used_house';
        return details;
    }
}

module.exports = OldHouseStrategy;
