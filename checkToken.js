require('dotenv').config();
const axios = require('axios');

async function checkToken() {
    const token = process.env.CHATWOOT_API_TOKEN;
    const url = process.env.CHATWOOT_URL;
    
    console.log('🔍 Prüfe Token-Typ...\n');
    console.log('Token:', token.substring(0, 10) + '...');
    
    // Test 1: User Profile
    try {
        const profile = await axios.get(`${url}/api/v1/profile`, {
            headers: { 'api_access_token': token }
        });
        console.log('✅ Dies ist ein User Access Token');
        console.log('User:', profile.data.name);
        console.log('Email:', profile.data.email);
        console.log('Rolle:', profile.data.role);
        console.log('\n⚠️  Du brauchst einen Platform API Token für volle Funktionalität!');
        return;
    } catch (e) {
        console.log('❌ Kein User Token');
    }
    
    // Test 2: Platform Token
    try {
        const accounts = await axios.get(`${url}/platform/api/v1/accounts`, {
            headers: { 'api_access_token': token }
        });
        console.log('✅ Dies ist ein Platform API Token');
        console.log('Accounts:', accounts.data.length);
        return;
    } catch (e) {
        console.log('❌ Kein Platform Token');
    }
    
    console.log('❌ Token ist ungültig oder falsch konfiguriert');
}

checkToken();
