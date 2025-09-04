require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const axios = require('axios');
const crypto = require('crypto');

puppeteer.use(StealthPlugin());

// Konfiguration
const CHATWOOT_URL = process.env.CHATWOOT_URL;
const INBOX_IDENTIFIER = process.env.CHATWOOT_INBOX_IDENTIFIER;
const HMAC_KEY = process.env.CHATWOOT_HMAC_KEY;
const KAUFMICH_USERNAME = process.env.KAUFMICH_USERNAME;
const KAUFMICH_PASSWORD = process.env.KAUFMICH_PASSWORD;

// Chatwoot Public API Helper
class ChatwootPublicAPI {
    constructor() {
        this.apiUrl = `${CHATWOOT_URL}/public/api/v1/inboxes/${INBOX_IDENTIFIER}`;
    }

    // HMAC für Benutzer generieren
    generateHMAC(identifier) {
        return crypto
            .createHmac('sha256', HMAC_KEY)
            .update(identifier)
            .digest('hex');
    }

    // Kontakt erstellen oder aktualisieren
    async createOrUpdateContact(identifier, name, email = null, avatarUrl = null) {
        try {
            const identifierHash = this.generateHMAC(identifier);
            
            const data = {
                identifier: identifier,
                identifier_hash: identifierHash,
                name: name,
                email: email,
                avatar_url: avatarUrl,
                custom_attributes: {
                    source: 'kaufmich.com',
                    synced_at: new Date().toISOString()
                }
            };

            console.log(`📤 Erstelle/Update Kontakt: ${name}`);
            
            const response = await axios.post(
                `${this.apiUrl}/contacts`,
                data,
                {
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );

            console.log(`✅ Kontakt erstellt/aktualisiert: ${name}`);
            return response.data;
        } catch (error) {
            console.error('❌ Fehler beim Kontakt erstellen:', error.response?.data || error.message);
            return null;
        }
    }

    // Konversation erstellen
    async createConversation(contactIdentifier) {
        try {
            const identifierHash = this.generateHMAC(contactIdentifier);
            
            const response = await axios.post(
                `${this.apiUrl}/conversations`,
                {
                    contact_identifier: contactIdentifier,
                    contact_identifier_hash: identifierHash
                },
                {
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );

            console.log(`✅ Konversation erstellt`);
            return response.data;
        } catch (error) {
            console.error('❌ Fehler beim Erstellen der Konversation:', error.response?.data || error.message);
            return null;
        }
    }

    // Nachricht senden
    async sendMessage(contactIdentifier, message) {
        try {
            const identifierHash = this.generateHMAC(contactIdentifier);
            
            const response = await axios.post(
                `${this.apiUrl}/messages`,
                {
                    contact_identifier: contactIdentifier,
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
            console.error('❌ Fehler beim Senden der Nachricht:', error.response?.data || error.message);
            return null;
        }
    }
}

// Kaufmich Bot
class KaufmichBot {
    constructor() {
        this.browser = null;
        this.page = null;
        this.chatwoot = new ChatwootPublicAPI();
        this.processedMessages = new Set(); // Um Duplikate zu vermeiden
    }

    async init() {
        console.log('🚀 Starte Kaufmich-Chatwoot Sync (Public API)...');
        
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
                const messageId = msg.getAttribute('data-id');
                
                if (text) {
                    messageList.push({
                        id: messageId,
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
        console.log(`\n🔄 Synchronisiere Chat: ${chat.name}`);
        
        // Öffne Chat
        await this.openChat(chat.name);
        
        // Hole Nachrichten
        const messages = await this.getMessages();
        
        if (messages.length === 0) {
            console.log(`⚠️ Keine Nachrichten in Chat mit ${chat.name}`);
            return;
        }
        
        // Erstelle eindeutige Identifier für den Kontakt
        const contactIdentifier = `kaufmich_${chat.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
        
        // Erstelle/Update Kontakt in Chatwoot
        const contact = await this.chatwoot.createOrUpdateContact(
            contactIdentifier,
            chat.name,
            null, // Email unbekannt
            null  // Avatar URL unbekannt
        );
        
        if (!contact) {
            console.error(`❌ Konnte Kontakt für ${chat.name} nicht erstellen`);
            return;
        }
        
        // Erstelle Konversation wenn nötig
        const conversation = await this.chatwoot.createConversation(contactIdentifier);
        
        // Sende die letzten ungelesenen Nachrichten
        console.log(`📤 Sende Nachrichten zu Chatwoot...`);
        
        // Nimm nur die letzten Nachrichten (je nach Anzahl ungelesener)
        const messagesToSync = messages.slice(-Math.max(chat.unreadCount, 5));
        
        for (const msg of messagesToSync) {
            // Erstelle eine eindeutige Nachricht-ID
            const messageKey = `${chat.name}_${msg.id || msg.time}_${msg.text.substring(0, 20)}`;
            
            // Überspringe bereits verarbeitete Nachrichten
            if (this.processedMessages.has(messageKey)) {
                continue;
            }
            
            // Formatiere die Nachricht
            let formattedMessage = msg.text;
            
            // Wenn es eine Kundennachricht ist, füge Info hinzu
            if (msg.sender === 'customer') {
                formattedMessage = `💬 ${msg.text}`;
            } else {
                // Model-Nachrichten kennzeichnen
                formattedMessage = `✉️ [Model Antwort] ${msg.text}`;
            }
            
            // Füge Zeitstempel hinzu wenn vorhanden
            if (msg.time && msg.time !== 'Unbekannt') {
                formattedMessage += ` (${msg.time})`;
            }
            
            await this.chatwoot.sendMessage(contactIdentifier, formattedMessage);
            this.processedMessages.add(messageKey);
            
            // Kleine Pause zwischen Nachrichten
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        console.log(`✅ Chat ${chat.name} synchronisiert (${messagesToSync.length} Nachrichten)`);
    }

    async syncAllChats() {
        try {
            await this.init();
            await this.login();
            await this.goToMessenger();
            
            const chats = await this.getChats();
            
            // Synchronisiere nur Chats mit ungelesenen Nachrichten
            const unreadChats = chats.filter(chat => chat.hasUnread);
            console.log(`\n📨 ${unreadChats.length} Chats mit ungelesenen Nachrichten\n`);
            
            // Limitiere auf die ersten 5 Chats für den Test
            const chatsToSync = unreadChats.slice(0, 5);
            console.log(`🧪 Synchronisiere zunächst ${chatsToSync.length} Chats als Test\n`);
            
            for (const chat of chatsToSync) {
                await this.syncChatToChaatwoot(chat);
                
                // Zurück zur Chat-Liste
                await this.goToMessenger();
                
                // Pause zwischen Chats
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
            
            console.log('\n✅ Test-Synchronisation abgeschlossen!');
            console.log(`📊 ${this.processedMessages.size} Nachrichten verarbeitet`);
            
            if (unreadChats.length > 5) {
                console.log(`\n💡 Es gibt noch ${unreadChats.length - 5} weitere Chats mit ungelesenen Nachrichten.`);
                console.log('   Führe das Script erneut aus, um alle zu synchronisieren.');
            }
            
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
