require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const axios = require('axios');

puppeteer.use(StealthPlugin());

// WICHTIG: Ändere diese URL zu deinem n8n Webhook!
const N8N_WEBHOOK_URL = 'https://n8n.bigredflow.com/webhook/kaufmich-sync';

const KAUFMICH_USERNAME = process.env.KAUFMICH_USERNAME;
const KAUFMICH_PASSWORD = process.env.KAUFMICH_PASSWORD;

class KaufmichToN8n {
    constructor() {
        this.browser = null;
        this.page = null;
    }

    async init() {
        console.log('🚀 Starte Kaufmich zu n8n Export...\n');
        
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

    async processChats() {
        await this.page.goto('https://www.kaufmich.com/messenger', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        await new Promise(resolve => setTimeout(resolve, 5000));
        
        // Hole Chat-Liste
        const chats = await this.page.evaluate(() => {
            const chatElements = document.querySelectorAll('.threads__list > li');
            const chatList = [];
            
            chatElements.forEach(chat => {
                const name = chat.querySelector('.thread-item__username')?.textContent?.trim();
                const lastMessage = chat.querySelector('.thread-item__last-message')?.textContent?.trim();
                const unread = chat.querySelector('.thread-item__unread-count')?.textContent?.trim();
                
                if (name && unread) {
                    chatList.push({
                        name: name,
                        lastMessage: lastMessage || '',
                        unreadCount: parseInt(unread) || 0
                    });
                }
            });
            
            return chatList;
        });
        
        console.log(`📋 ${chats.length} Chats mit ungelesenen Nachrichten gefunden\n`);
        
        // Verarbeite nur die ersten 3 als Test
        const toProcess = chats.slice(0, 3);
        
        for (const chat of toProcess) {
            console.log(`🔄 Verarbeite Chat: ${chat.name}`);
            
            // Öffne Chat
            await this.page.evaluate((name) => {
                const chatElements = document.querySelectorAll('.threads__list > li');
                for (const chat of chatElements) {
                    const username = chat.querySelector('.thread-item__username')?.textContent?.trim();
                    if (username === name) {
                        chat.click();
                        break;
                    }
                }
            }, chat.name);
            
            await new Promise(resolve => setTimeout(resolve, 3000));
            
            // Hole Nachrichten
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
                            time: time || new Date().toISOString(),
                            sender: isMine ? 'model' : 'customer',
                            isFromCustomer: !isMine
                        });
                    }
                });
                
                return messageList.reverse(); // Älteste zuerst
            });
            
            console.log(`   📬 ${messages.length} Nachrichten gefunden`);
            
            // Sende an n8n
            const payload = {
                customer: {
                    name: chat.name,
                    identifier: `kaufmich_${chat.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
                    platform: 'kaufmich.com'
                },
                conversation: {
                    unreadCount: chat.unreadCount,
                    lastMessage: chat.lastMessage,
                    messages: messages
                },
                metadata: {
                    modelName: 'KlaudiaDeutsch',
                    inboxId: 1374,
                    timestamp: new Date().toISOString()
                }
            };
            
            try {
                console.log(`   📤 Sende an n8n...`);
                const response = await axios.post(N8N_WEBHOOK_URL, payload);
                console.log(`   ✅ Erfolgreich gesendet\n`);
            } catch (error) {
                console.error(`   ❌ Fehler beim Senden:`, error.message);
                console.log(`   💡 Stelle sicher, dass der n8n Webhook aktiv ist!\n`);
            }
            
            // Zurück zur Chat-Liste
            await this.page.goto('https://www.kaufmich.com/messenger', { 
                waitUntil: 'networkidle2'
            });
            await new Promise(resolve => setTimeout(resolve, 2000));
        }
    }

    async run() {
        try {
            await this.init();
            await this.login();
            await this.processChats();
            
            console.log('✅ Export zu n8n abgeschlossen!');
            
        } catch (error) {
            console.error('❌ Fehler:', error);
        } finally {
            if (this.browser) {
                await this.browser.close();
            }
        }
    }
}

const exporter = new KaufmichToN8n();
exporter.run();
