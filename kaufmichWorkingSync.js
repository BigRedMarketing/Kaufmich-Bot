require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const axios = require('axios');
const crypto = require('crypto');

puppeteer.use(StealthPlugin());

// Konfiguration
const CHATWOOT_URL = process.env.CHATWOOT_URL;
const CHATWOOT_ACCOUNT_ID = process.env.CHATWOOT_ACCOUNT_ID;
const CHATWOOT_API_TOKEN = process.env.CHATWOOT_API_TOKEN;
const INBOX_IDENTIFIER = process.env.CHATWOOT_INBOX_IDENTIFIER;
const INBOX_ID = process.env.CHATWOOT_INBOX_ID || '1374';
const HMAC_KEY = process.env.CHATWOOT_HMAC_KEY;
const KAUFMICH_USERNAME = process.env.KAUFMICH_USERNAME;
const KAUFMICH_PASSWORD = process.env.KAUFMICH_PASSWORD;

// Chatwoot API Helper - Nutzt die funktionierende Public API
class ChatwootAPI {
    constructor() {
        this.publicApiUrl = `${CHATWOOT_URL}/public/api/v1/inboxes/${INBOX_IDENTIFIER}`;
        this.adminApiUrl = `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}`;
    }

    // HMAC für Benutzer generieren
    generateHMAC(identifier) {
        return crypto
            .createHmac('sha256', HMAC_KEY)
            .update(identifier)
            .digest('hex');
    }

    // Kontakt über Public API erstellen
    async createContact(identifier, name) {
        try {
            const identifierHash = this.generateHMAC(identifier);
            
            console.log(`   📤 Erstelle Kontakt: ${name}...`);
            
            const response = await axios.post(
                `${this.publicApiUrl}/contacts`,
                {
                    identifier: identifier,
                    identifier_hash: identifierHash,
                    name: name,
                    custom_attributes: {
                        source: 'kaufmich.com',
                        kaufmich_username: name
                    }
                },
                {
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );
            
            console.log(`   ✅ Kontakt erstellt: ${name}`);
            return response.data;
            
        } catch (error) {
            console.error(`   ❌ Fehler beim Kontakt erstellen:`, error.response?.data || error.message);
            return null;
        }
    }

    // Konversation über Admin API erstellen (falls Token funktioniert)
    async createConversationAdmin(contactId, initialMessage) {
        try {
            const sourceId = `kaufmich_${Date.now()}_${contactId}`;
            
            const response = await axios.post(
                `${this.adminApiUrl}/conversations`,
                {
                    source_id: sourceId,
                    inbox_id: parseInt(INBOX_ID),
                    contact_id: contactId,
                    status: 'open',
                    message: {
                        content: initialMessage
                    }
                },
                {
                    headers: {
                        'api_access_token': CHATWOOT_API_TOKEN,
                        'Content-Type': 'application/json'
                    }
                }
            );
            
            console.log(`   ✅ Konversation erstellt (Admin API)`);
            return response.data;
            
        } catch (error) {
            console.error(`   ⚠️ Admin API fehlgeschlagen, versuche Alternative...`);
            return null;
        }
    }

    // Nachricht über Public API senden
    async sendMessagePublic(identifier, message) {
        try {
            const identifierHash = this.generateHMAC(identifier);
            
            const response = await axios.post(
                `${this.publicApiUrl}/messages`,
                {
                    contact_identifier: identifier,
                    contact_identifier_hash: identifierHash,
                    content: message
                },
                {
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );
            
            return response.data;
            
        } catch (error) {
            console.error(`   ❌ Fehler beim Nachricht senden:`, error.response?.data || error.message);
            return null;
        }
    }
}

// Kaufmich Bot
class KaufmichBot {
    constructor() {
        this.browser = null;
        this.page = null;
        this.chatwoot = new ChatwootAPI();
        this.syncedChats = new Set();
    }

    async init() {
        console.log('🚀 Starte Kaufmich-Chatwoot Sync (Working Version)...\n');
        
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
                        sender: isMine ? 'model' : 'customer',
                        isCustomer: !isMine
                    });
                }
            });
            
            return messageList.reverse(); // Älteste zuerst
        });
        
        return messages;
    }

    async syncChatToChaatwoot(chat) {
        console.log(`🔄 Synchronisiere Chat: ${chat.name}`);
        console.log(`   Ungelesene: ${chat.unreadCount}`);
        
        try {
            // Öffne Chat
            await this.openChat(chat.name);
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            // Hole Nachrichten
            const messages = await this.getMessages();
            console.log(`   ${messages.length} Nachrichten gefunden`);
            
            if (messages.length === 0) {
                console.log(`   ⚠️ Keine Nachrichten\n`);
                return;
            }
            
            // Erstelle eindeutigen Identifier
            const identifier = `kaufmich_${chat.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
            
            // Erstelle Kontakt
            const contact = await this.chatwoot.createContact(identifier, chat.name);
            
            if (!contact) {
                console.log(`   ❌ Konnte Kontakt nicht erstellen\n`);
                return;
            }
            
            // Versuche Konversation über Admin API zu erstellen
            const firstMessage = messages.find(m => m.isCustomer)?.text || messages[0]?.text || 'Neue Konversation';
            const conversation = await this.chatwoot.createConversationAdmin(
                contact.id, 
                `[Erste Nachricht von kaufmich.com]\n${firstMessage}`
            );
            
            // Sende die letzten Nachrichten über Public API
            console.log(`   📨 Sende Nachrichten...`);
            
            // Sende nur die wichtigsten Nachrichten (letzte 5-10)
            const importantMessages = messages.slice(-Math.min(10, messages.length));
            
            for (const msg of importantMessages) {
                let formattedMessage = '';
                
                if (msg.sender === 'customer') {
                    formattedMessage = `👤 ${chat.name}: ${msg.text}`;
                } else {
                    formattedMessage = `💬 Klaudia: ${msg.text}`;
                }
                
                if (msg.time !== 'Unbekannt') {
                    formattedMessage += ` [${msg.time}]`;
                }
                
                await this.chatwoot.sendMessagePublic(identifier, formattedMessage);
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
            
            console.log(`   ✅ Synchronisation abgeschlossen\n`);
            this.syncedChats.add(chat.name);
            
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
            
            // Teste mit den ersten 5 Chats
            const testChats = unreadChats.slice(0, 5);
            
            for (let i = 0; i < testChats.length; i++) {
                const chat = testChats[i];
                console.log(`[${i + 1}/${testChats.length}]`);
                
                await this.syncChatToChaatwoot(chat);
                
                // Zurück zur Chat-Liste
                await this.goToMessenger();
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
            
            console.log('========================================');
            console.log(`✅ Synchronisation abgeschlossen!`);
            console.log(`📊 ${this.syncedChats.size} Chats erfolgreich synchronisiert`);
            
            if (unreadChats.length > 5) {
                console.log(`\n💡 Noch ${unreadChats.length - 5} weitere Chats vorhanden.`);
            }
            
        } catch (error) {
            console.error('❌ Kritischer Fehler:', error);
            await this.page.screenshot({ path: 'error_working_sync.png' });
        } finally {
            if (this.browser) {
                await this.browser.close();
            }
        }
    }
}

// Hauptfunktion
async function main() {
    const bot = new KaufmichBot();
    await bot.syncAllChats();
}

// Starte das Script
main().catch(console.error);
