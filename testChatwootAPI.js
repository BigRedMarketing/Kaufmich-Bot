require('dotenv').config();
const axios = require('axios');

const CHATWOOT_URL = process.env.CHATWOOT_URL;
const CHATWOOT_API_TOKEN = process.env.CHATWOOT_API_TOKEN;
const CHATWOOT_ACCOUNT_ID = process.env.CHATWOOT_ACCOUNT_ID;

async function testAPI() {
    console.log('🔍 Teste Chatwoot API...');
    console.log(`URL: ${CHATWOOT_URL}`);
    console.log(`Account ID: ${CHATWOOT_ACCOUNT_ID}`);
    console.log(`Token (erste 10 Zeichen): ${CHATWOOT_API_TOKEN.substring(0, 10)}...`);
    
    try {
        // Test 1: Mit api_access_token Header
        console.log('\n📡 Test 1: api_access_token Header');
        const response1 = await axios.get(
            `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}/contacts`,
            {
                headers: {
                    'api_access_token': CHATWOOT_API_TOKEN,
                    'Content-Type': 'application/json'
                }
            }
        );
        console.log('✅ Erfolg! API funktioniert mit api_access_token');
        console.log(`Gefundene Kontakte: ${response1.data.payload.length}`);
        
    } catch (error1) {
        console.log('❌ Fehler mit api_access_token:', error1.response?.data || error1.message);
        
        // Test 2: Mit Authorization Bearer Header
        try {
            console.log('\n📡 Test 2: Authorization Bearer Header');
            const response2 = await axios.get(
                `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}/contacts`,
                {
                    headers: {
                        'Authorization': `Bearer ${CHATWOOT_API_TOKEN}`,
                        'Content-Type': 'application/json'
                    }
                }
            );
            console.log('✅ Erfolg! API funktioniert mit Authorization Bearer');
            console.log(`Gefundene Kontakte: ${response2.data.payload.length}`);
            
        } catch (error2) {
            console.log('❌ Fehler mit Authorization Bearer:', error2.response?.data || error2.message);
            
            // Test 3: Mit einfachem Authorization Header
            try {
                console.log('\n📡 Test 3: Authorization Header');
                const response3 = await axios.get(
                    `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}/contacts`,
                    {
                        headers: {
                            'Authorization': CHATWOOT_API_TOKEN,
                            'Content-Type': 'application/json'
                        }
                    }
                );
                console.log('✅ Erfolg! API funktioniert mit Authorization');
                console.log(`Gefundene Kontakte: ${response3.data.payload.length}`);
                
            } catch (error3) {
                console.log('❌ Fehler mit Authorization:', error3.response?.data || error3.message);
            }
        }
    }
    
    // Test Account Info
    console.log('\n📡 Teste Account-Endpunkt...');
    try {
        const accountResponse = await axios.get(
            `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}`,
            {
                headers: {
                    'api_access_token': CHATWOOT_API_TOKEN
                }
            }
        );
        console.log('✅ Account gefunden:', accountResponse.data.name);
    } catch (accountError) {
        console.log('❌ Account-Fehler:', accountError.response?.data || accountError.message);
    }
}

testAPI();
