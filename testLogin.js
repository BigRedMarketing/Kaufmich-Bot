const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

async function testLogin() {
    console.log('🚀 Starte Login-Test für kaufmich.com...');
    
    const browser = await puppeteer.launch({
        headless: "new",
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-blink-features=AutomationControlled'
        ],
        defaultViewport: { width: 1366, height: 768 }
    });
    
    const page = await browser.newPage();
    
    try {
        // Schritt 1: Zur Webseite navigieren
        console.log('📍 Navigiere zu kaufmich.com...');
        await page.goto('https://www.kaufmich.com/', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        // Screenshot der Startseite
        await page.screenshot({ path: 'step1_homepage.png' });
        console.log('📸 Screenshot der Homepage gespeichert');
        
        // Warte kurz
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // Schritt 2: Login-Button suchen und klicken
        console.log('🔍 Suche Login-Button...');
        try {
            await page.waitForSelector('[data-testid="header-login-button"]', { 
                visible: true, 
                timeout: 10000 
            });
            await page.click('[data-testid="header-login-button"]');
            console.log('✅ Login-Button geklickt');
        } catch (e) {
            console.error('❌ Login-Button nicht gefunden');
            await page.screenshot({ path: 'error_no_login_button.png' });
            throw e;
        }
        
        // Warte auf das Modal
        console.log('⏳ Warte auf Login-Modal...');
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // Screenshot nach Modal öffnen
        await page.screenshot({ path: 'step2_login_modal.png' });
        console.log('📸 Screenshot des Login-Modals gespeichert');
        
        // Schritt 3: Login-Felder ausfüllen
        console.log('📝 Fülle Login-Formular aus...');
        
        // Username eingeben
        try {
            await page.waitForSelector('[data-testid="login-widget-username-input"]', { 
                visible: true, 
                timeout: 10000 
            });
            await page.type('[data-testid="login-widget-username-input"]', 'KlaudiaDeutsch', { delay: 100 });
            console.log('✅ Username eingegeben');
        } catch (e) {
            console.error('❌ Username-Feld nicht gefunden');
            await page.screenshot({ path: 'error_no_username_field.png' });
            throw e;
        }
        
        // Password eingeben
        try {
            await page.type('[data-testid="login-widget-password-input"]', 'MyNi!78563412', { delay: 100 });
            console.log('✅ Passwort eingegeben');
        } catch (e) {
            console.error('❌ Passwort-Feld nicht gefunden');
            await page.screenshot({ path: 'error_no_password_field.png' });
            throw e;
        }
        
        // Screenshot vor dem Login
        await page.screenshot({ path: 'step3_before_login.png' });
        console.log('📸 Screenshot vor dem Login gespeichert');
        
        // Schritt 4: Login-Button klicken
        console.log('🔐 Klicke Login-Button...');
        try {
            await page.click('[data-testid="login-widget-login-button"]');
            console.log('✅ Login-Button geklickt');
        } catch (e) {
            console.error('❌ Login-Submit-Button nicht gefunden');
            await page.screenshot({ path: 'error_no_submit_button.png' });
            throw e;
        }
        
        // Warte auf Navigation
        console.log('⏳ Warte auf Login-Erfolg...');
        await new Promise(resolve => setTimeout(resolve, 8000));
        
        // Prüfe ob wir eingeloggt sind
        const currentUrl = page.url();
        console.log(`📍 Aktuelle URL: ${currentUrl}`);
        
        // Screenshot nach Login
        await page.screenshot({ path: 'step4_after_login.png', fullPage: true });
        console.log('📸 Screenshot nach Login gespeichert');
        
        // Versuche zum Messenger zu navigieren
        console.log('📬 Navigiere zum Messenger...');
        await page.goto('https://www.kaufmich.com/messenger', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
        });
        
        await new Promise(resolve => setTimeout(resolve, 3000));
        
        // Final Screenshot
        await page.screenshot({ path: 'step5_messenger_page.png', fullPage: true });
        console.log('✅ Screenshot des Messengers gespeichert');
        
        // Prüfe ob wir wirklich im Messenger sind
        const messengerUrl = page.url();
        if (messengerUrl.includes('messenger')) {
            console.log('✅ Erfolgreich im Messenger angekommen!');
        } else {
            console.log('❌ Messenger konnte nicht erreicht werden');
            console.log(`   Aktuelle URL: ${messengerUrl}`);
        }
        
    } catch (error) {
        console.error('❌ Fehler:', error.message);
        await page.screenshot({ path: 'error_screenshot.png', fullPage: true });
    } finally {
        console.log('🏁 Schließe Browser...');
        await browser.close();
        console.log('✅ Test beendet');
    }
}

testLogin();
