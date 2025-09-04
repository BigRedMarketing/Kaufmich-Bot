require('dotenv').config();

console.log('🔍 Chatwoot Konfiguration:');
console.log('URL:', process.env.CHATWOOT_URL);
console.log('Account ID:', process.env.CHATWOOT_ACCOUNT_ID);
console.log('Inbox Identifier:', process.env.CHATWOOT_INBOX_IDENTIFIER);
console.log('HMAC Key:', process.env.CHATWOOT_HMAC_KEY);

// Teste verschiedene Endpoint-Formate
const axios = require('axios');

async function testEndpoints() {
    const CHATWOOT_URL = process.env.CHATWOOT_URL;
    const INBOX_IDENTIFIER = process.env.CHATWOOT_INBOX_IDENTIFIER;
    
    console.log('\n📡 Teste verschiedene Endpoint-Formate...\n');
    
    // Test 1: Widget API
    try {
        console.log('Test 1: Widget API');
        const url1 = `${CHATWOOT_URL}/widget/api/v1/inboxes/${INBOX_IDENTIFIER}/contacts`;
        console.log('URL:', url1);
        const response1 = await axios.post(url1, {
            identifier: 'test123',
            name: 'Test User'
        });
        console.log('✅ Widget API funktioniert!');
    } catch (e) {
        console.log('❌ Widget API Fehler:', e.response?.status || e.message);
    }
    
    // Test 2: Public API v1
    try {
        console.log('\nTest 2: Public API v1');
        const url2 = `${CHATWOOT_URL}/public/api/v1/inboxes/${INBOX_IDENTIFIER}/contacts`;
        console.log('URL:', url2);
        const response2 = await axios.post(url2, {
            identifier: 'test123',
            name: 'Test User'
        });
        console.log('✅ Public API v1 funktioniert!');
    } catch (e) {
        console.log('❌ Public API v1 Fehler:', e.response?.status || e.message);
    }
    
    // Test 3: API v1 mit inbox_id
    try {
        console.log('\nTest 3: API v1 mit Inbox ID');
        // Hier müsstest du die numerische Inbox ID einsetzen
        const INBOX_ID = process.env.CHATWOOT_INBOX_ID || 1374; // ERSETZE MIT DEINER INBOX ID!
        const url3 = `${CHATWOOT_URL}/api/v1/widget/inboxes/${INBOX_ID}/contacts`;
        console.log('URL:', url3);
        const response3 = await axios.post(url3, {
            identifier: 'test123',
            name: 'Test User'
        });
        console.log('✅ API v1 mit Inbox ID funktioniert!');
    } catch (e) {
        console.log('❌ API v1 Fehler:', e.response?.status || e.message);
    }
}

testEndpoints();
