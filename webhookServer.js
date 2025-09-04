require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const axios = require('axios');

const app = express();
app.use(bodyParser.json());

const PORT = 3000;
const CHATWOOT_API_TOKEN = process.env.CHATWOOT_API_TOKEN;
const CHATWOOT_URL = process.env.CHATWOOT_URL;
const CHATWOOT_ACCOUNT_ID = process.env.CHATWOOT_ACCOUNT_ID;
const INBOX_ID = process.env.CHATWOOT_INBOX_ID || '1374';

// Speicher für Kontakt-IDs
const contactMap = new Map();

// Webhook Endpoint für kaufmich Nachrichten
app.post('/webhook/kaufmich', async (req, res) => {
    console.log('📨 Webhook empfangen:', req.body);
    
    const { customerName, messages, identifier } = req.body;
    
    try {
        // Finde oder erstelle Kontakt
        let contactId = contactMap.get(identifier);
        
        if (!contactId) {
            // Suche Kontakt in Chatwoot
            const searchResponse = await axios.get(
                `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}/contacts/search?q=${customerName}`,
                {
                    headers: {
                        'api_access_token': CHATWOOT_API_TOKEN
                    }
                }
            );
            
            if (searchResponse.data.payload.length > 0) {
                contactId = searchResponse.data.payload[0].id;
                contactMap.set(identifier, contactId);
            } else {
                // Erstelle neuen Kontakt über Admin API
                const createResponse = await axios.post(
                    `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}/contacts`,
                    {
                        inbox_id: parseInt(INBOX_ID),
                        name: customerName,
                        identifier: identifier
                    },
                    {
                        headers: {
                            'api_access_token': CHATWOOT_API_TOKEN,
                            'Content-Type': 'application/json'
                        }
                    }
                );
                
                contactId = createResponse.data.payload.contact.id;
                contactMap.set(identifier, contactId);
            }
        }
        
        // Erstelle Konversation
        const conversationResponse = await axios.post(
            `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}/conversations`,
            {
                source_id: `kaufmich_${identifier}_${Date.now()}`,
                inbox_id: parseInt(INBOX_ID),
                contact_id: contactId,
                status: 'open'
            },
            {
                headers: {
                    'api_access_token': CHATWOOT_API_TOKEN,
                    'Content-Type': 'application/json'
                }
            }
        );
        
        const conversationId = conversationResponse.data.id;
        
        // Sende Nachrichten
        for (const msg of messages) {
            await axios.post(
                `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}/conversations/${conversationId}/messages`,
                {
                    content: `[${msg.time}] ${msg.sender}: ${msg.text}`,
                    message_type: 'incoming',
                    private: false
                },
                {
                    headers: {
                        'api_access_token': CHATWOOT_API_TOKEN,
                        'Content-Type': 'application/json'
                    }
                }
            );
        }
        
        res.json({ success: true, conversationId });
        
    } catch (error) {
        console.error('❌ Fehler:', error.response?.data || error.message);
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`🚀 Webhook Server läuft auf Port ${PORT}`);
    console.log(`📡 Webhook URL: http://localhost:${PORT}/webhook/kaufmich`);
});
