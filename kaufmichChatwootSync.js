require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const axios = require('axios');
const crypto = require('crypto');

puppeteer.use(StealthPlugin());

// Chatwoot Konfiguration
const CHATWOOT_URL = process.env.CHATWOOT_URL;
const CHATWOOT_API_TOKEN = process.env.CHATWOOT_API_TOKEN;
const CHATWOOT_ACCOUNT_ID = process.env.CHATWOOT_ACCOUNT_ID;
const CHATWOOT_INBOX_IDENTIFIER = process.env.CHATWOOT_INBOX_IDENTIFIER;
const CHATWOOT_HMAC_KEY = process.env.CHATWOOT_HMAC_KEY;

// Kaufmich Konfiguration
const KAUFMICH_USERNAME = process.env.KAUFMICH_USERNAME;
const KAUFMICH_PASSWORD = process.env.KAUFMICH_PASSWORD;

// Chatwoot API Helper
class ChatwootAPI {
    constructor() {
        this.apiUrl = `${CHATWOOT_URL}/api/v1/accounts/${CHATWOOT_ACCOUNT_ID}`;
        this.headers = {
            'Content-Type': 'application/json',
            'api_access_token': CHATWOOT_API_TOKEN
};


    }

    // HMAC für Benutzer generieren
    generateHMAC(identifier) {
        return crypto
            .createHmac('sha256', CHATWOOT_HMAC_KEY)
            .update(identifier)
            .digest('hex');
    }

    // Kontakt erstellen oder finden
    async findOrCreateContact(name, identifier) {
        try {
            // Zuerst suchen ob Kontakt existiert
            const searchResponse = await axios.get(
                `${this.apiUrl}/contacts/search?q=${identifier}`,
                { headers: this.headers }
            );

            if (searchResponse.data.payload.length > 0) {
                return searchResponse.data.payload[0];
            }

            // Wenn nicht, erstelle neuen Kontakt
            const response = await axios.post(
                `${this.apiUrl}/contacts`,
                {
                    name: name,
                    identifier: identifier,
                    custom_attributes: {
                        source: 'kaufmich.com'
                    }
                },
                { headers: this.headers }
            );

            return response.data.payload.contact;
        } catch (error) {
            console.error('Fehler beim Erstellen/Finden des Kontakts:', error.response?.data || error.message);
            return null;
        }
    }

    // Konversation erstellen oder finden
    async findOrCreateConversation(contactId) {
        try {
            // Prüfe ob bereits eine offene Konversation existiert
            const response = await axios.get(
                `${this.apiUrl}/conversations?status=open&contact_id=${contactId}`,
                { headers: this.headers }
            );

            const conversations = response.data.data.payload;
            const inboxConversation = conversations.find(conv => 
                conv.inbox_id === parseInt(CHATWOOT_INBOX_IDENTIFIER)
            );

            if (inboxConversation) {
                return inboxConversation;
            }

            // Erstelle neue Konversation
            const createResponse = await axios.post(
                `${this.apiUrl}/conversations`,
                {
                    source_id: `kaufmich_${contactId}_${Date.now()}`,
                    inbox_id: CHATWOOT_INBOX_IDENTIFIER,
                    contact_id: contactId,
                    status: 'open'
                },
                { headers: this.headers }
            );

            return createResponse.data;
        } catch (error) {
            console.error('Fehler beim Erstellen der Konversation:', error.response?.data || error.message);
            return null;
        }
    }

    // Nachricht senden
    async sendMessage(conversationId, message, isPrivate = false) {
        try {
            const response = await axios.post(
                `${this.apiUrl}/conversations/${conversationId}/messages`,
                {
                    content: message,
                    message_type: isPrivate ? 'private' : 'incoming',
                    private: isPrivate
                },
                { headers: this.headers }
            );

            return response.data;
        } catch (error) {
            console.error('Fehler beim Senden der Nachricht:', error.response?.data || error.message);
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
    }

    async init() {
        console.log('🚀 Starte Kaufmich-Chatwoot Sync...');
        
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
        
        // Login durchführen
        await this.page.click('[data-testid="header-login-button"]');
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        await this.page.type('[data-testid="login-widget-username-input"]', KAUFMICH_USERNAME, { delay: 100 });
        await this.page.type('[data-testid="login-widget-password-input"]', KAUFMICH_PASSWORD, { delay: 100 });
        await this.page.click('[data-testid="login-widget-login-button"]');
        
        console.log('⏳ Warte auf Login...');
        await new Promise(resolve => setTimeout(resolve, 8000));
        
        console.log('✅ Login erfolgreich');
    }

    async goToMessenger() {
        console.log('📬 Navigiere zum Messenger...');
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
                const chatId = chat.getAttribute('data-id');
                
                if (name) {
                    chatList.push({
                        id: chatId,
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
        
        console.log(`✅ ${chats.length} Chats gefunden`);
        return chats;
    }

    async openChat(chatName) {
        console.log(`💬 Öffne Chat mit ${chatName}...`);
        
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
        console.log('📖 Lese Nachrichten...');
        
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
                        sender: isMine ? 'model' : 'customer'
                    });
                }
            });
            
            return messageList;
        });
        
        console.log(`📬 ${messages.length} Nachrichten gefunden`);
        return messages;
    }

    async syncChatToChaatwoot(chat) {
        console.log(`🔄 Synchronisiere Chat: ${chat.name}`);
        
        // Öffne Chat
        await this.openChat(chat.name);
        
        // Hole Nachrichten
        const messages = await this.getMessages();
        
        if (messages.length === 0) {
            console.log(`⚠️ Keine Nachrichten in Chat mit ${chat.name}`);
            return;
        }
        
        // Erstelle/Finde Kontakt in Chatwoot
        const contact = await this.chatwoot.findOrCreateContact(chat.name, chat.name.toLowerCase());
        if (!contact) {
            console.error(`❌ Konnte Kontakt für ${chat.name} nicht erstellen`);
            return;
        }
        
        // Erstelle/Finde Konversation
        const conversation = await this.chatwoot.findOrCreateConversation(contact.id);
        if (!conversation) {
            console.error(`❌ Konnte Konversation für ${chat.name} nicht erstellen`);
            return;
        }
        
        // Sende Nachrichten zu Chatwoot
        console.log(`📤 Sende ${messages.length} Nachrichten zu Chatwoot...`);
        
        // Sende Info-Nachricht
        await this.chatwoot.sendMessage(
            conversation.id,
            `🔄 Sync von kaufmich.com - ${messages.length} Nachrichten gefunden`,
            true // Private Notiz
        );
        
        // Sende die letzten Nachrichten (maximal 10)
        const recentMessages = messages.slice(-10);
        for (const msg of recentMessages) {
            const formattedMessage = `[${msg.time}] ${msg.sender === 'customer' ? chat.name : 'Model'}: ${msg.text}`;
            await this.chatwoot.sendMessage(conversation.id, formattedMessage);
            
            // Kleine Pause zwischen Nachrichten
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        
        console.log(`✅ Chat ${chat.name} synchronisiert`);
    }

    async syncAllChats() {
        try {
            await this.init();
            await this.login();
            await this.goToMessenger();
            
            const chats = await this.getChats();
            
            // Synchronisiere nur Chats mit ungelesenen Nachrichten
            const unreadChats = chats.filter(chat => chat.hasUnread);
            console.log(`📨 ${unreadChats.length} Chats mit ungelesenen Nachrichten`);
            
            for (const chat of unreadChats) {
                await this.syncChatToChaatwoot(chat);
                
                // Zurück zur Chat-Liste
                await this.goToMessenger();
                
                // Kleine Pause zwischen Chats
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
            
            console.log('✅ Alle Chats synchronisiert!');
            
        } catch (error) {
            console.error('❌ Fehler:', error);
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

// Starte den Bot
main().catch(console.error);
