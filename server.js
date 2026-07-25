/**
 * Page Pulse — URL Audit API
 * Task A Backend: Express + Axios + Cheerio
 */

const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

/**
 * POST /api/audit
 * Body: { url: string }
 * Returns: JSON audit report
 */
app.post('/api/audit', async (req, res) => {
    const startTime = Date.now();
    const { url } = req.body;

    // ── Validation ──
    if (!url || typeof url !== 'string') {
        return res.status(400).json({
            success: false,
            error: 'URL is required',
            code: 'MISSING_URL'
        });
    }

    let targetUrl = url.trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
        targetUrl = 'https://' + targetUrl;
    }

    try {
        new URL(targetUrl);
    } catch {
        return res.status(400).json({
            success: false,
            error: 'Invalid URL format',
            code: 'INVALID_URL'
        });
    }

    // ── Fetch with timeout ──
    let response;
    try {
        response = await axios.get(targetUrl, {
            timeout: 10000,
            maxRedirects: 5,
            headers: {
                'User-Agent': 'PagePulse-AuditBot/1.0'
            },
            responseType: 'text',
            validateStatus: () => true // Don't throw on 4xx/5xx
        });
    } catch (err) {
        const code = err.code;
        if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
            return res.status(504).json({
                success: false,
                error: 'Request timed out after 10 seconds',
                code: 'TIMEOUT'
            });
        }
        if (code === 'ENOTFOUND' || code === 'ECONNREFUSED') {
            return res.status(502).json({
                success: false,
                error: 'Could not connect to the server. Check the URL.',
                code: 'CONNECTION_FAILED'
            });
        }
        return res.status(500).json({
            success: false,
            error: err.message,
            code: 'FETCH_ERROR'
        });
    }

    // ── Non-HTML check ──
    const contentType = response.headers['content-type'] || '';
    if (!contentType.includes('text/html')) {
        return res.status(415).json({
            success: false,
            error: `Non-HTML response detected (${contentType || 'unknown'})`,
            code: 'NON_HTML',
            statusCode: response.status,
            contentType
        });
    }

    // ── Parse HTML ──
    const $ = cheerio.load(response.data);
    const responseTimeMs = Date.now() - startTime;

    // Title
    const title = $('title').text().trim() || null;

    // Meta description
    const metaDescription = $('meta[name="description"]').attr('content')?.trim() 
        || $('meta[property="og:description"]').attr('content')?.trim() 
        || null;

    // H1 count
    const h1Count = $('h1').length;

    // Images missing alt
    const images = $('img');
    let imagesMissingAlt = 0;
    images.each((_, el) => {
        const alt = $(el).attr('alt');
        if (!alt || alt.trim() === '') imagesMissingAlt++;
    });

    // Word count (strip tags, count words)
    const bodyText = $('body').text() || '';
    const cleanText = bodyText.replace(/\s+/g, ' ').trim();
    const wordCount = cleanText ? cleanText.split(/\s+/).length : 0;

    // ── Response ──
    res.json({
        success: true,
        url: targetUrl,
        statusCode: response.status,
        statusText: response.statusText,
        responseTimeMs,
        title,
        metaDescription,
        h1Count,
        imagesMissingAlt,
        imagesTotal: images.length,
        wordCount,
        timestamp: new Date().toISOString()
    });
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'page-pulse' });
});

app.listen(PORT, () => {
    console.log(`🚀 Page Pulse API running on http://localhost:${PORT}`);
});