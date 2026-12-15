// sync.js - Node.js script to sync Turso DB and Excel without any npm dependencies
const fs = require('fs');
const path = require('path');

// Read env variables
function loadEnv() {
    const envPath = path.join(__dirname, '.env.local');
    if (!fs.existsSync(envPath)) return {};
    const content = fs.readFileSync(envPath, 'utf8');
    const env = {};
    content.split('\n').forEach(line => {
        const match = line.match(/^\s*([\w.-]+)\s*=\s*["']?([^"'\r\n]+)["']?/);
        if (match) env[match[1]] = match[2];
    });
    return env;
}

const env = loadEnv();
const sharedUrl = (env.TURSO_SHARED_URL || '').replace('libsql://', 'https://');
const sharedToken = env.TURSO_SHARED_TOKEN;

async function queryTurso(url, token, sql) {
    const res = await fetch(`${url}/v2/pipeline`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
            requests: [
                { type: 'execute', stmt: { sql } },
                { type: 'close' }
            ]
        })
    });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    }
    const data = await res.json();
    return data.results?.[0]?.response?.result || data.batched?.[0]?.response?.result;
}

async function sync() {
    try {
        console.log('Fetching active master orders from Turso...');
        const sql = `
            SELECT "PRO ORDER" as orderCode, "#MOLDTYPE" as moldType 
            FROM OVN_DATA 
            WHERE "PRO ORDER" IS NOT NULL 
              AND Status NOT LIKE '9%'
              AND ("#MOLDTYPE" IS NULL OR "#MOLDTYPE" NOT IN ('LAMINATING', 'DIE-CUT'))
        `;
        const result = await queryTurso(sharedUrl, sharedToken, sql);
        if (!result || !result.rows) {
            console.log('No data returned.');
            return;
        }

        // Format to CSV
        const headers = ['order_code', 'mold_type'];
        const csvLines = [headers.join(',')];
        
        result.rows.forEach(row => {
            const orderCode = row[0]?.value || '';
            const moldType = row[1]?.value || '';
            csvLines.push(`"${orderCode}","${moldType}"`);
        });

        const csvPath = path.join(__dirname, 'master_orders.csv');
        fs.writeFileSync(csvPath, csvLines.join('\n'), 'utf8');
        console.log(`Successfully synced ${result.rows.length} records to master_orders.csv`);
    } catch (error) {
        console.error('Sync failed:', error.message);
        process.exit(1);
    }
}

sync();
