import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_TIMEOUT_SEC = 600  # 10 minutes

# In-memory cache
feed_cache = {
    "data": None,
    "last_fetched": None
}

def clean_html_whitespace(html_content):
    if not html_content:
        return ""
    # Replace multiple spaces/newlines with a single space, but keep tags separate
    cleaned = re.sub(r'\s+', ' ', html_content)
    return cleaned.strip()

def parse_iso_date(date_str):
    try:
        # e.g., 2026-06-16T00:00:00-07:00 or similar
        # Strip timezone offset for parsing if it's there
        clean_date = re.sub(r'([-+]\d{2}):(\d{2})$', r'\1\2', date_str)
        # Parse ISO format
        dt = datetime.fromisoformat(clean_date)
        return dt.strftime('%Y-%m-%d'), dt.strftime('%B %d, %Y')
    except Exception:
        return "", date_str

def fetch_and_parse_feed():
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
    req = urllib.request.Request(FEED_URL, headers=headers)
    
    # Increase timeout to avoid hanging
    with urllib.request.urlopen(req, timeout=15) as response:
        xml_data = response.read()
    
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    entries = root.findall('atom:entry', ns)
    
    updates = []
    
    for entry in entries:
        title = entry.find('atom:title', ns).text if entry.find('atom:title', ns) is not None else ""
        updated_raw = entry.find('atom:updated', ns).text if entry.find('atom:updated', ns) is not None else ""
        id_str = entry.find('atom:id', ns).text if entry.find('atom:id', ns) is not None else ""
        content_element = entry.find('atom:content', ns)
        
        content_html = content_element.text if content_element is not None else ""
        
        date_iso, date_formatted = parse_iso_date(updated_raw)
        if not date_formatted and title:
            date_formatted = title
            
        # Split entry content by <h3>...</h3> tags
        parts = re.split(r'<h3>(.*?)</h3>', content_html, flags=re.DOTALL)
        
        if len(parts) <= 1:
            # No <h3> tags, treat the whole content as one update
            body = clean_html_whitespace(content_html)
            link_match = re.search(r'href="([^"]+)"', body)
            link = link_match.group(1) if link_match else None
            
            # Estimate update type
            update_type = "Update"
            if "feature" in body.lower():
                update_type = "Feature"
            elif "issue" in body.lower() or "bug" in body.lower():
                update_type = "Issue"
            elif "deprecated" in body.lower():
                update_type = "Deprecation"
                
            updates.append({
                "id": f"{id_str}_0",
                "date_formatted": date_formatted,
                "date_iso": date_iso,
                "type": update_type,
                "body_html": body,
                "link": link
            })
        else:
            for idx in range(1, len(parts), 2):
                update_type = parts[idx].strip()
                update_body = parts[idx+1].strip() if idx+1 < len(parts) else ""
                update_body_clean = clean_html_whitespace(update_body)
                
                # Find link in this specific update
                link_match = re.search(r'href="([^"]+)"', update_body_clean)
                link = link_match.group(1) if link_match else None
                
                updates.append({
                    "id": f"{id_str}_{idx//2}",
                    "date_formatted": date_formatted,
                    "date_iso": date_iso,
                    "type": update_type,
                    "body_html": update_body_clean,
                    "link": link
                })
                
    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/updates')
def get_updates():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = datetime.now()
    
    # Check if cache is valid
    if (not force_refresh and 
        feed_cache["data"] is not None and 
        feed_cache["last_fetched"] is not None and 
        (now - feed_cache["last_fetched"]).total_seconds() < CACHE_TIMEOUT_SEC):
        return jsonify({
            "status": "success",
            "source": "cache",
            "last_fetched": feed_cache["last_fetched"].isoformat(),
            "updates": feed_cache["data"]
        })
        
    try:
        data = fetch_and_parse_feed()
        feed_cache["data"] = data
        feed_cache["last_fetched"] = now
        return jsonify({
            "status": "success",
            "source": "network",
            "last_fetched": now.isoformat(),
            "updates": data
        })
    except Exception as e:
        # If network fetch fails but we have cached data, fall back to cache
        if feed_cache["data"] is not None:
            return jsonify({
                "status": "warning",
                "error": str(e),
                "source": "cache_fallback",
                "last_fetched": feed_cache["last_fetched"].isoformat(),
                "updates": feed_cache["data"]
            })
        return jsonify({
            "status": "error",
            "error": str(e)
        }), 500

if __name__ == '__main__':
    # Default Flask port is 5000
    app.run(debug=True, port=5000)
