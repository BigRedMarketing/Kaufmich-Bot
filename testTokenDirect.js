require('dotenv').config();
const axios = require('axios');

async function testToken() {
    const token = 'wmuYzpMVmQAbKYxyGwi7FPxV';
    const url = 'https://chatwoot.bigredflow.com';
    
    console.log('🔍 Teste Token direkt...\n');
    
    // Test verschiedene Endpoints
    const tests = [
        { name: 'Profile', url: `${url}/api/v1/profile` },
        { name: 'Accounts', url: `${url}/api/v1/accounts` },
        { name: 'Platform', url: `${url}/platform/api/v1/accounts` },
        { name: 'Contacts', url: `${url}/api/v1/accounts/2/contacts` },
    ];
    
    for (const test of tests) {
        try {
            const response = await axios.get(test.url, {
                headers: { 
                    'api_access_token': token,
                    'Content-Type': 'application/json'
                }
            });
            console.log(`✅ ${test.name}: Funktioniert!`);
            console.log(`   Daten:`, JSON.stringify(response.data).substring(0, 100) + '...\n');
        } catch (error) {
            console.log(`❌ ${test.name}: ${error.response?.data?.errors?.[0] || error.message}\n`);
        }
    }
}

testToken();
