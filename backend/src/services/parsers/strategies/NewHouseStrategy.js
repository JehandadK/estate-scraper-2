const PropertyStrategy = require('./PropertyStrategy');

class NewHouseStrategy extends PropertyStrategy {
    matches(url) {
        return url.includes('/shinchiku-ikkodate/');
    }

    getSelectors() {
        const baseSelectors = super.getSelectors();
        return {
            ...baseSelectors,
            layout: '.madori',
        };
    }

    processListItem(rawItem) {
        const cleaned = this.parser.cleanPropertyData(rawItem);
        if (cleaned) {
            cleaned.propertyType = 'new_house';
        }
        return cleaned;
    }

    processDetail(rawDetail) {
        const details = { ...rawDetail };

        if (details.area) {
            const areaData = this.parser.extractArea(details.area);
            details.area = {
                land: areaData,
            };
        }

        details.propertyType = 'new_house';
        return details;
    }
}

module.exports = NewHouseStrategy;
