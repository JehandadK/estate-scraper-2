/**
 * Base strategy for property parsing.
 * Defines the interface for specific property type parsers (Land, Old House, New House).
 */
class PropertyStrategy {
    constructor(parser) {
        this.parser = parser;
    }

    /**
     * Identifies if this strategy handles the given URL.
     * @param {string} url 
     * @returns {boolean}
     */
    matches(url) {
        return false;
    }

    /**
     * Returns the CSS selectors specific to this property type.
     * @returns {Object}
     */
    getSelectors() {
        return {
            listItem: '.bukken_info',
            title: '.bukken_name a',
            price: '.kakaku',
            description: '.bukken_comment',
            details: '.bukken_detail_table',
            nextPage: '.pager .next a',
            propertyId: '.bukken_info',
            location: '.bukken_address',
            area: '.menseki',
            buildingType: '.kouzou',
            age: '.nensu',
            transportation: '.koutuu'
        };
    }

    /**
     * Processes a raw list item extracted from the browser.
     * @param {Object} rawItem 
     * @returns {Object}
     */
    processListItem(rawItem) {
        return rawItem;
    }

    /**
     * Processes raw detail data extracted from the browser.
     * @param {Object} rawDetail 
     * @returns {Object}
     */
    processDetail(rawDetail) {
        return rawDetail;
    }
}

module.exports = PropertyStrategy;
