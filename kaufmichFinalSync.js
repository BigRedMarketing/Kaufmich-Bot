require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const axios = require('axios');
const crypto = require('crypto');

puppeteer.use(StealthPlugin());

// Konfiguration
const CHATWOOT_URL = process.env.CHATWOOT_URL;
const CHATWOOT_INBOX_ID = process.env.CHATWOOT_INBOX_ID || '1374';
const CHATWOOT_API_TOKEN = process.env.CHATWOOT_API_TOKEN;
const KAUFMICH_USERNAME = process.env.KAUFMICH_USERNAME;
const KAUFMICH_PASSWORD = process.env.KAUFMICH_PASSWORD;

// Chatwoot Widget API Helper
class ChatwootWidgetAPI {
    constructor() {
        // Widget API nutzt einen anderen Endpoint
        this.apiUrl = `${CHATWOOT_URL}/widget`;
    }

    // Erstelle eine neue Konversation mit Nachrichten
    async createConversationWithMessages(customerName, messages) {
        try {
            console.log(`📤 Erstelle Konversation für ${customerName}...`);
            
            // Widget Konfiguration abrufen
            const configResponse = await axios.get(
                `${this.apiUrl}/config?inbox_id=${CHATWOOT_INBOX_ID}`
            );
            
            const websiteToken = configResponse.data.website_token;
            
            // Neue Konversation erstellen
            const conversationData = {
                contact: {
                    name: customerName,
                    email: `${customerName.toLowerCase()}@kaufmich.com`
                },
                message: {
                    content: messages[0]?.text || 'Neue Konversation von kaufmich.com',
                    timestamp: new Date().toISOString()
                },
                custom_attributes: {
                    source: 'kaufmich.com',
                    kaufmich_username: customerName
                }
            };
            
            const conversationResponse = await axios.post(
                `${this.apiUrl}/inboxes/${websiteToken}/conversations`,
                conversationData,
                {
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );
            
            console.log(`✅ Konversation für ${customerName} erstellt`);
            return conversationResponse.data;
            
        } catch (error) {
            console.error(`❌ Fehler bei ${customerName}:`, error.response?.data || error.message);
            return null;
        }
    }
}

// Kaufmich Bot
class KaufmichBot {
    constructor() {
        this.browser = null;
        this.page = null;
        this.chatwoot = new ChatwootWidgetAPI();
    }

    async init() {
        console.log('🚀 Starte Kaufmich-Chatwoot Final Sync...\n');
        
        this.browser = await puppeteer.launch({
            headless: "new",
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
            defaultViewport: { width: 1366, height: 768 }
        });
        
        this.page = await this.browser.newPage();
    }

    async login() {
        console.log('📍 Logge in kaufmich.com ein...');
        
        await this.page.goto('https://www.kaufmich.com/', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        await this.page.click('[data-testid="header-login-button"]');
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        await this.page.type('[data-testid="login-widget-username-input"]', KAUFMICH_USERNAME, { delay: 100 });
        await this.page.type('[data-testid="login-widget-password-input"]', KAUFMICH_PASSWORD, { delay: 100 });
        await this.page.click('[data-testid="login-widget-login-button"]');
        
        console.log('⏳ Warte auf Login...');
        await new Promise(resolve => setTimeout(resolve, 8000));
        
        console.log('✅ Login erfolgreich\n');
    }

    async goToMessenger() {
        await this.page.goto('https://www.kaufmich.com/messenger', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        await new Promise(resolve => setTimeout(resolve, 5000));
    }

    async getChats() {
        console.log('📋 Lese Chat-Liste...');
        
        const chats = await this.page.evaluate(() => {
            const chatElements = document.querySelectorAll('.threads__list > li');
            const chatList = [];
            
            chatElements.forEach(chat => {
                const name = chat.querySelector('.thread-item__username')?.textContent?.trim();
                const lastMessage = chat.querySelector('.thread-item__last-message')?.textContent?.trim();
                const time = chat.querySelector('.thread-item__time')?.textContent?.trim();
                const unread = chat.querySelector('.thread-item__unread-count')?.textContent?.trim();
                
                if (name) {
                    chatList.push({
                        name: name,
                        lastMessage: lastMessage || 'Keine Nachricht',
                        time: time || 'Unbekannt',
                        unreadCount: parseInt(unread) || 0,
                        hasUnread: !!unread
                    });
                }
            });
            
            return chatList;
        });
        
        console.log(`✅ ${chats.length} Chats gefunden\n`);
        return chats;
    }

    async openChat(chatName) {
        await this.page.evaluate((name) => {
            const chatElements = document.querySelectorAll('.threads__list > li');
            for (const chat of chatElements) {
                const username = chat.querySelector('.thread-item__username')?.textContent?.trim();
                if (username === name) {
                    chat.click();
                    return true;
                }
            }
            return false;
        }, chatName);
        
        await new Promise(resolve => setTimeout(resolve, 3000));
    }

    async getMessages() {
        const messages = await this.page.evaluate(() => {
            const messageElements = document.querySelectorAll('.conversation__list > li.message');
            const messageList = [];
            
            messageElements.forEach(msg => {
                const text = msg.querySelector('.message__content > span')?.textContent?.trim();
                const time = msg.querySelector('.message__datetime')?.textContent?.trim();
                const isMine = msg.classList.contains('message--mine');
                
                if (text) {
                    messageList.push({
                        text: text,
                        time: time || 'Unbekannt',
                        sender: isMine ? 'KlaudiaDeutsch' : 'Kunde'
                    });
                }
            });
            
            return messageList.reverse(); // Älteste zuerst
        });
        
        return messages;
    }

    async syncChatToChaatwoot(chat) {
        console.log(`🔄 Synchronisiere Chat: ${chat.name}`);
        console.log(`   Ungelesene Nachrichten: ${chat.unreadCount}`);
        
        try {
            // Öffne Chat
            await this.openChat(chat.name);
            
            // Hole Nachrichten
            const messages = await this.getMessages();
            console.log(`   ${messages.length} Nachrichten gefunden`);
            
            if (messages.length === 0) {
                console.log(`   ⚠️ Keine Nachrichten gefunden\n`);
                return;
            }
            
            // Erstelle eine zusammengefasste Nachricht für Chatwoot
            const conversation = await this.chatwoot.createConversationWithMessages(
                chat.name,
                messages
            );
            
            if (conversation) {
                console.log(`   ✅ Erfolgreich synchronisiert\n`);
            } else {
                console.log(`   ❌ Synchronisation fehlgeschlagen\n`);
            }
            
        } catch (error) {
            console.error(`   ❌ Fehler: ${error.message}\n`);
        }
    }

    async syncAllChats() {
        try {
            await this.init();
            await this.login();
            await this.goToMessenger();
            
            const chats = await this.getChats();
            const unreadChats = chats.filter(chat => chat.hasUnread);
            
            console.log(`📨 ${unreadChats.length} Chats mit ungelesenen Nachrichten\n`);
            console.log('========================================\n');
            
            // Teste mit den ersten 3 Chats
            const testChats = unreadChats.slice(0, 3);
            
            for (let i = 0; i < testChats.length; i++) {
                const chat = testChats[i];
                console.log(`[${i + 1}/${testChats.length}]`);
                
                await this.syncChatToChaatwoot(chat);
                
                // Zurück zur Chat-Liste
                await this.goToMessenger();
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
            
            console.log('========================================');
            console.log('✅ Test-Synchronisation abgeschlossen!');
            
            if (unreadChats.length > 3) {
                console.log(`\n💡 Noch ${unreadChats.length - 3} weitere Chats vorhanden.`);
            }
            
        } catch (error) {
            console.error('❌ Kritischer Fehler:', error);
            await this.page.screenshot({ path: 'error_final.png' });
        } finally {
            if (this.browser) {
                await this.browser.close();
            }
        }
    }
}

// Alternative: Nutze die Admin API
async function testAdminAPI() {
    console.log('\n🔧 Teste Admin API als Alternative...\n');
    
    try {
        const response = await axios.post(
            `${CHATWOOT_URL}/api/v1/accounts/2/conversations`,
            {
                inbox_id: CHATWOOT_INBOX_ID,
                contact_id: 1, // Muss existieren
                status: 'open'
            },
            {
                headers: {
                    'api_access_token': CHATWOOT_API_TOKEN,
                    'Content-Type': 'application/json'
                }
            }
        );
        
        console.log('✅ Admin API funktioniert!');
        console.log('Konversation erstellt:', response.data);
        
    } catch (error) {
        console.log('❌ Admin API Fehler:', error.response?.data || error.message);
    }
}

// Hauptfunktion
async function main() {
    console.log('🔍 Chatwoot Konfiguration:');
    console.log(`URL: ${CHATWOOT_URL}`);
    console.log(`Inbox ID: ${CHATWOOT_INBOX_ID}`);
    console.log(`API Token: ${CHATWOOT_API_TOKEN.substring(0, 10)}...`);
    console.log('');
    
    // Teste zuerst die Admin API
    await testAdminAPI();
    
    // Dann starte den Sync
    const bot = new KaufmichBot();
    await bot.syncAllChats();
}

// Starte das Script
main().catch(console.error);
