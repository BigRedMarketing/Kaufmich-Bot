require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const axios = require('axios');

puppeteer.use(StealthPlugin());

const KAUFMICH_USERNAME = process.env.KAUFMICH_USERNAME;
const KAUFMICH_PASSWORD = process.env.KAUFMICH_PASSWORD;
const WEBHOOK_URL = 'http://localhost:3000/webhook/kaufmich';

class KaufmichBot {
    constructor() {
        this.browser = null;
        this.page = null;
    }

    async init() {
        console.log('🚀 Starte Kaufmich-Chatwoot Webhook Sync...\n');
        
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
                        sender: isMine ? 'Model' : 'Kunde'
                    });
                }
            });
            
            return messageList.reverse();
        });
        
        return messages;
    }

    async syncChatViaWebhook(chat) {
        console.log(`🔄 Synchronisiere Chat: ${chat.name}`);
        console.log(`   Ungelesene: ${chat.unreadCount}`);
        
        try {
            await this.openChat(chat.name);
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            const messages = await this.getMessages();
            console.log(`   ${messages.length} Nachrichten gefunden`);
            
            if (messages.length === 0) {
                console.log(`   ⚠️ Keine Nachrichten\n`);
                return;
            }
            
            // Sende an Webhook
            const identifier = `kaufmich_${chat.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
            
            console.log(`   📤 Sende an Webhook...`);
            const response = await axios.post(WEBHOOK_URL, {
                customerName: chat.name,
                identifier: identifier,
                messages: messages.slice(-10) // Letzte 10 Nachrichten
            });
            
            console.log(`   ✅ Erfolgreich synchronisiert (Conversation ID: ${response.data.conversationId})\n`);
            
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
            
            const testChats = unreadChats.slice(0, 3);
            
            for (let i = 0; i < testChats.length; i++) {
                const chat = testChats[i];
                console.log(`[${i + 1}/${testChats.length}]`);
                
                await this.syncChatViaWebhook(chat);
                
                await this.goToMessenger();
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
            
            console.log('========================================');
            console.log('✅ Webhook-Synchronisation abgeschlossen!');
            
        } catch (error) {
            console.error('❌ Kritischer Fehler:', error);
        } finally {
            if (this.browser) {
                await this.browser.close();
            }
        }
    }
}

async function main() {
    const bot = new KaufmichBot();
    await bot.syncAllChats();
}

main().catch(console.error);
