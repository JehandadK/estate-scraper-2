#!/usr/bin/env python3
"""
Nifty Real Estate Scraper using Docling
Downloads and converts Nifty land properties page for analysis
"""

import json
import os
import sys
from datetime import datetime
from pathlib import Path

from docling.document_converter import DocumentConverter


def setup_docling_converter():
    """Setup Docling converter with optimal settings for web scraping"""
    # Create converter with default settings
    converter = DocumentConverter()
    return converter


def scrape_nifty_properties(url, output_dir="./data"):
    """
    Scrape Nifty properties page using Docling

    Args:
        url (str): Target URL to scrape
        output_dir (str): Directory to save results

    Returns:
        dict: Scraped and processed data
    """
    print(f"Starting Docling scrape of: {url}")

    # Create output directory
    Path(output_dir).mkdir(parents=True, exist_ok=True)

    # Setup converter
    converter = setup_docling_converter()

    try:
        # Convert the URL
        print("Converting URL with Docling...")
        result = converter.convert(url)

        # Extract document content
        document = result.document

        # Get basic document info
        doc_info = {
            "url": url,
            "timestamp": datetime.now().isoformat(),
            "page_count": len(document.pages) if hasattr(document, 'pages') else 1,
            "title": getattr(document, 'title', 'Unknown'),
        }

        print(f"Document info: {doc_info}")

        # Extract text content
        text_content = document.export_to_markdown()

        # Extract tables if any
        tables = []
        try:
            if hasattr(document, 'tables') and document.tables:
                for i, table in enumerate(document.tables):
                    table_data = {
                        "table_id": i,
                        "table_info": str(table) if table else "Empty table"
                    }
                    # Try to extract table data safely
                    try:
                        if hasattr(table, 'data'):
                            table_data["data"] = str(table.data)
                        if hasattr(table, 'to_dict'):
                            table_data["table_dict"] = table.to_dict()
                    except Exception as e:
                        table_data["extraction_error"] = str(e)

                    tables.append(table_data)
        except Exception as e:
            tables = [{"error": f"Table extraction failed: {str(e)}"}]

        # Extract structured data
        structured_data = {
            "document_info": doc_info,
            "text_content": text_content,
            "tables": tables,
            "raw_content": str(document.export_to_dict()) if hasattr(document, 'export_to_dict') else None
        }

        # Save results
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

        # Save markdown
        md_file = f"{output_dir}/nifty_properties_{timestamp}.md"
        with open(md_file, 'w', encoding='utf-8') as f:
            f.write(text_content)

        # Save JSON data
        json_file = f"{output_dir}/nifty_properties_{timestamp}.json"
        with open(json_file, 'w', encoding='utf-8') as f:
            json.dump(structured_data, f, ensure_ascii=False, indent=2)

        print(f"Results saved to:")
        print(f"  Markdown: {md_file}")
        print(f"  JSON: {json_file}")

        # Analyze content for property data
        property_analysis = analyze_property_content(text_content, structured_data)

        # Save analysis
        analysis_file = f"{output_dir}/nifty_analysis_{timestamp}.json"
        with open(analysis_file, 'w', encoding='utf-8') as f:
            json.dump(property_analysis, f, ensure_ascii=False, indent=2)

        print(f"  Analysis: {analysis_file}")

        return {
            "structured_data": structured_data,
            "analysis": property_analysis,
            "files": {
                "markdown": md_file,
                "json": json_file,
                "analysis": analysis_file
            }
        }

    except Exception as e:
        print(f"Error during scraping: {str(e)}")
        return {"error": str(e)}


def analyze_property_content(text_content, structured_data):
    """
    Analyze the scraped content to extract property-specific information

    Args:
        text_content (str): Markdown text content
        structured_data (dict): Full structured data

    Returns:
        dict: Analysis results
    """
    analysis = {
        "content_stats": {
            "text_length": len(text_content),
            "lines": len(text_content.split('\n')),
            "tables_found": len(structured_data.get("tables", [])),
        },
        "property_indicators": {},
        "potential_data_fields": [],
        "images_found": [],
        "links_found": []
    }

    # Look for property-related keywords
    property_keywords = [
        "価格", "面積", "坪", "万円", "土地", "売地", "住所", "アクセス",
        "最寄り駅", "徒歩", "平米", "㎡", "坪数", "建ぺい率", "容積率",
        "用途地域", "都市計画", "接道", "地目", "権利", "建築条件"
    ]

    for keyword in property_keywords:
        count = text_content.count(keyword)
        if count > 0:
            analysis["property_indicators"][keyword] = count

    # Extract potential URLs for images
    lines = text_content.split('\n')
    for line in lines:
        if '![' in line or 'src=' in line:
            analysis["images_found"].append(line.strip())
        if 'http' in line and ('jpg' in line or 'png' in line or 'gif' in line):
            analysis["images_found"].append(line.strip())

    # Look for structured data patterns
    for line in lines:
        if any(keyword in line for keyword in property_keywords):
            analysis["potential_data_fields"].append(line.strip())

    return analysis


def main():
    """Main execution function"""
    # Target URL
    url = "https://myhome.nifty.com/tochi/saitama/sokashi_ct/"

    # Create data directory in backend
    script_dir = Path(__file__).parent
    project_root = script_dir.parent
    data_dir = project_root / "backend" / "data" / "nifty_scrape"

    print(f"Scraping Nifty Properties: {url}")
    print(f"Output directory: {data_dir}")

    # Perform scraping
    results = scrape_nifty_properties(url, str(data_dir))

    if "error" in results:
        print(f"Scraping failed: {results['error']}")
        sys.exit(1)

    # Print summary
    print("\n=== SCRAPING SUMMARY ===")
    analysis = results["analysis"]
    print(f"Text length: {analysis['content_stats']['text_length']} characters")
    print(f"Lines: {analysis['content_stats']['lines']}")
    print(f"Tables found: {analysis['content_stats']['tables_found']}")
    print(f"Property keywords detected: {len(analysis['property_indicators'])}")
    print(f"Images found: {len(analysis['images_found'])}")
    print(f"Potential data fields: {len(analysis['potential_data_fields'])}")

    if analysis['property_indicators']:
        print("\nProperty keywords found:")
        for keyword, count in analysis['property_indicators'].items():
            print(f"  {keyword}: {count} times")

    print(f"\nFiles created:")
    for file_type, file_path in results["files"].items():
        print(f"  {file_type}: {file_path}")


if __name__ == "__main__":
    main()