const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

async function readChats() {
    console.log('🚀 Starte Chat-Reader für kaufmich.com...');
    
    const browser = await puppeteer.launch({
        headless: "new",
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        defaultViewport: { width: 1366, height: 768 }
    });
    
    const page = await browser.newPage();
    
    try {
        // Login (wie vorher)
        console.log('📍 Navigiere zu kaufmich.com...');
        await page.goto('https://www.kaufmich.com/', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        // Login durchführen
        await page.click('[data-testid="header-login-button"]');
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        await page.type('[data-testid="login-widget-username-input"]', 'KlaudiaDeutsch', { delay: 100 });
        await page.type('[data-testid="login-widget-password-input"]', 'MyNi!78563412', { delay: 100 });
        await page.click('[data-testid="login-widget-login-button"]');
        
        console.log('⏳ Warte auf Login...');
        await new Promise(resolve => setTimeout(resolve, 8000));
        
        // Zum Messenger
        console.log('📬 Gehe zum Messenger...');
        await page.goto('https://www.kaufmich.com/messenger', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        await new Promise(resolve => setTimeout(resolve, 5000));
        
        // Chats auslesen
        console.log('📋 Lese Chat-Liste...');
        
        const chats = await page.evaluate(() => {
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
                        unreadCount: unread || '0',
                        hasUnread: !!unread
                    });
                }
            });
            
            return chatList;
        });
        
        console.log(`\n✅ ${chats.length} Chats gefunden:\n`);
        chats.forEach((chat, index) => {
            console.log(`${index + 1}. ${chat.name}`);
            console.log(`   Letzte Nachricht: ${chat.lastMessage}`);
            console.log(`   Zeit: ${chat.time}`);
            if (chat.hasUnread) {
                console.log(`   🔴 Ungelesene Nachrichten: ${chat.unreadCount}`);
            }
            console.log('---');
        });
        
    } catch (error) {
        console.error('❌ Fehler:', error.message);
    } finally {
        await browser.close();
        console.log('\n✅ Browser geschlossen');
    }
}

readChats();
