// Lädt das Puppeteer-Modul
const puppeteer = require('puppeteer');

async function loginLoadAllChatsViaScrollAndSendTestMessage() {
    console.log('Starte Login, Laden aller Chats via Scrollen, Lesen und Senden...');

    const browser = await puppeteer.launch({
        headless: "new",
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        defaultViewport: { width: 1366, height: 768 }
    });
    const page = await browser.newPage();

    // --- Login-Teil (wie zuvor) ---
    console.log('Führe Login aus...');
    await page.goto('https://www.kaufmich.com/', { waitUntil: 'networkidle2' });
    try {
        await page.click('#onetrust-accept-btn-handler', { timeout: 3000 });
        console.log('Cookie-Banner vermutlich akzeptiert.');
    } catch (error) { console.log('Cookie-Banner nicht gefunden/geklickt.'); }
    try { // Fehlerbehandlung für Popup-Öffnen hinzugefügt
        await page.click('[data-testid="header-login-button"]');
        console.log('Login-Popup geöffnet.');
    } catch (e) {
        console.error('Konnte Login-Popup-Button nicht klicken:', e);
        await browser.close(); return;
    }
    await page.waitForSelector('[data-testid="login-widget-username-input"]', { visible: true, timeout: 10000 });
    await page.type('[data-testid="login-widget-username-input"]', 'KlaudiaDeutsch', { delay: 50 });
    await page.type('[data-testid="login-widget-password-input"]', 'MyNi!78563412', { delay: 50 });
    await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 20000 }).catch(e =>
            console.log('Keine klassische Navigation nach Login oder Timeout.')),
        page.click('[data-testid="login-widget-login-button"]')
    ]);
    await new Promise(resolve => setTimeout(resolve, 5000));
    console.log('Erfolgreich eingeloggt (vermutlich).');
    // --- Ende Login-Teil ---

    // --- Messenger-Seite navigieren ---
    const messengerUrl = 'https://www.kaufmich.com/messenger?filter=all';
    console.log(`Navigiere zur Messenger-Seite: ${messengerUrl}...`);
    try { // Fehlerbehandlung für Navigation
        await page.goto(messengerUrl, { waitUntil: 'networkidle2', timeout: 25000 }); // Timeout leicht erhöht
        console.log('Messenger-Seite geladen.');
    } catch (e) {
        console.error(`Navigation zur Messenger-Seite (${messengerUrl}) fehlgeschlagen:`, e);
        await page.screenshot({ path: 'kaufmich_messenger_navi_fehler.png', fullPage: true });
        await browser.close(); return;
    }
    // --- Ende Messenger-Seite navigieren ---

    // NEU: Alle Chats laden durch Scrollen
    console.log('\nVersuche, alle Chats durch Scrollen zu laden...');
    const scrollableContainerSelector = 'div.threads';
    const chatItemSelector = `${scrollableContainerSelector} ul.threads__list > li.thread-item`;
    // Wir warten jetzt auf das ERSTE Chat-Item, bevor wir zu scrollen beginnen.
    // Das ist ein stärkeres Signal, dass die Liste initialisiert wurde.
    const firstChatItemSelector = `${scrollableContainerSelector} ul.threads__list > li.thread-item:first-child`;
    const loadMoreButtonSelector = `${scrollableContainerSelector} div.infinite-load__more-button > span`;

    let previousChatCount = 0;
    let currentChatCount = 0;
    let scrollAttempts = 0;
    const maxScrollAttempts = 25;

    try {
        console.log(`Warte auf initiales Laden der Chat-Liste (erstes Element: ${firstChatItemSelector})...`);
        // Timeout erhöht und auf das erste Kind-Element warten
        await page.waitForSelector(firstChatItemSelector, { visible: true, timeout: 25000 });
        console.log(`Scrollbarer Container '${scrollableContainerSelector}' und erstes Chat-Item gefunden.`);

        do { /* ... (Scroll-Logik wie zuvor) ... */
            previousChatCount = await page.evaluate(sel => document.querySelectorAll(sel).length, chatItemSelector);

            console.log(`Scrolle Container '${scrollableContainerSelector}' nach unten (Versuch ${scrollAttempts + 1})...`);
            await page.evaluate(selector => {
                const element = document.querySelector(selector);
                if (element) element.scrollTop = element.scrollHeight;
            }, scrollableContainerSelector);

            await new Promise(resolve => setTimeout(resolve, 3000)); // Wartezeit für das Laden neuer Inhalte

            try {
                await page.waitForSelector(loadMoreButtonSelector, { visible: true, timeout: 1000 });
                console.log('"Mehr laden"-Button gefunden. Klicke darauf...');
                await page.click(loadMoreButtonSelector);
                await new Promise(resolve => setTimeout(resolve, 3000));
            } catch (e) {
                // console.log('"Mehr laden"-Button nicht gefunden nach Scrollen.');
            }

            currentChatCount = await page.evaluate(sel => document.querySelectorAll(sel).length, chatItemSelector);
            console.log(`Chat-Anzahl: ${currentChatCount} (vorher: ${previousChatCount})`);

            scrollAttempts++;
            if (scrollAttempts >= maxScrollAttempts) {
                console.log('Maximale Anzahl an Scroll-Versuchen erreicht.');
                break;
            }
        } while (currentChatCount > previousChatCount && scrollAttempts < maxScrollAttempts);

        console.log('Scrollen/Laden weiterer Chats abgeschlossen.');

    } catch (error) {
        // Dieser Catch-Block fängt Fehler beim Warten auf firstChatItemSelector oder bei der Scroll-Logik selbst.
        console.log(`Fehler beim Scrollen oder Initialisieren der Chat-Liste (z.B. '${firstChatItemSelector}' nicht gefunden):`, error);
        // Der Screenshot wird jetzt hier gemacht, wenn das initiale Warten fehlschlägt.
        await page.screenshot({ path: 'kaufmich_scroll_init_fehler.png', fullPage: true });
        console.log('Screenshot des Fehlers beim Scroll-Setup gespeichert.');
        // Wir versuchen trotzdem, die Chats auszulesen, falls schon welche da sind (unwahrscheinlich bei Fehler hier).
    }
    // Der folgende Screenshot wird jetzt nur gemacht, wenn der try-Block oben erfolgreich war.
    // await page.screenshot({ path: 'kaufmich_nach_scrollen.png', fullPage: true });
    // console.log('Screenshot nach dem Scrollen gespeichert.');
    // --- Ende Alle Chats laden ---

    // --- Chat-Liste auslesen (Code wie zuvor) ---
    let allChats = [];
    let firstChatId = null;
    let firstChatUsername = null;
    console.log('\nLese die Chat-Liste aus...');
    try {
        const chatListQuery = `${scrollableContainerSelector} ul.threads__list`; // Der Selektor für die UL
        await page.waitForSelector(chatListQuery, { timeout: 10000 }); // Sicherstellen, dass die UL da ist.

        // Verwende den allgemeineren chatItemSelector, um alle li.thread-item zu bekommen
        allChats = await page.evaluate((itemSel) => {
            const chatItems = Array.from(document.querySelectorAll(itemSel));
            return chatItems.map(item => ({
                id: item.getAttribute('data-id'),
                username: item.querySelector('.thread-item__username')?.innerText.trim() || 'N/A',
            }));
        }, chatItemSelector); // chatItemSelector ist `${scrollableContainerSelector} ul.threads__list > li.thread-item`

        if (allChats.length > 0) {
            console.log(`\n--- Insgesamt ${allChats.length} Chats gefunden ---`);
            firstChatId = allChats[0].id;
            firstChatUsername = allChats[0].username;
            console.log(`Erster Chat in der Liste: ID ${firstChatId} (${firstChatUsername})`);
        } else {
            console.log('Keine Chats in der Liste gefunden, obwohl der Container vorhanden war.');
            await page.screenshot({ path: 'kaufmich_leere_chatliste.png', fullPage: true });
        }
    } catch (error) {
        console.error('Fehler beim Auslesen der Chat-Übersicht (nach Scroll-Versuch):', error);
        await page.screenshot({ path: 'kaufmich_chatliste_auslesefehler_nach_scroll.png', fullPage: true });
    }
    // --- Ende Chat-Liste auslesen ---

    // Nur fortfahren, wenn Chats gefunden wurden und der erste Chat ausgewählt werden kann
    if (firstChatId) {
        // --- Ersten Chat anklicken, Nachrichten lesen und Testnachricht senden (Code wie zuvor) ---
        console.log(`\nVersuche Chat mit ID ${firstChatId} (${firstChatUsername}) zu öffnen...`);
        try {
            const firstChatSelectorToClick = `${scrollableContainerSelector} li.thread-item[data-id="${firstChatId}"]`;
            await page.waitForSelector(firstChatSelectorToClick, { visible: true, timeout:10000 });
            await page.click(firstChatSelectorToClick);
            console.log(`Chat ${firstChatUsername} angeklickt. Warte auf Laden der Nachrichten...`);
            
            const conversationListSelector = 'ul.conversation__list';
            await page.waitForSelector(conversationListSelector, { visible: true, timeout: 15000 });
            console.log('Nachrichtenbereich für Chat ist geladen. Lese Nachrichten aus...');
            await new Promise(resolve => setTimeout(resolve, 2000));

            const messages = await page.evaluate((listSel) => { /* ... */
                const messageItems = Array.from(document.querySelectorAll(`${listSel} > li.message`));
                return messageItems.map(item => ({
                    id: item.getAttribute('data-id'),
                    text: item.querySelector('.message__content > span')?.innerText.trim() || 'N/A',
                    time: item.querySelector('.message__datetime')?.innerText.trim() || 'N/A',
                    sender: item.classList.contains('message--mine') ? 'Ich' : 'Partner'
                }));
            }, conversationListSelector);

            if (messages.length > 0) {
                console.log(`\n--- Nachrichten im Chat mit ${firstChatUsername} (ID: ${firstChatId}) ---`);
                messages.forEach(msg => console.log(`(${msg.time}) [${msg.sender}] (ID: ${msg.id}): ${msg.text}`));
            } else {
                console.log('Keine Nachrichten in diesem Chat gefunden.');
            }

            console.log('\nVersuche eine Testnachricht zu senden...');
            const messageInputSelector = 'pre.chat-editor__content';
            const sendMessageButtonSelector = 'div.chat-editor__quick-actions > a[title="Enter drücken um zu senden"]';
            const testMessage = "Hallo! Testnachricht via Scroll-Skript (v2). 😉";

            await page.waitForSelector(messageInputSelector, { visible: true });
            await page.focus(messageInputSelector);
            await page.keyboard.type(testMessage, { delay: 50 });
            console.log(`Nachricht eingetippt: "${testMessage}"`);

            await page.waitForSelector(sendMessageButtonSelector, { visible: true });
            await page.click(sendMessageButtonSelector);
            console.log('Sende-Button geklickt. Warte kurz...');
            await new Promise(resolve => setTimeout(resolve, 3000));

        } catch (error) {
            console.error(`Fehler im Chat mit ${firstChatUsername} (ID: ${firstChatId}):`, error);
            await page.screenshot({ path: `kaufmich_chat_${firstChatId}_interaktionsfehler.png`, fullPage: true });
        }
        // --- Ende Chat-Interaktion ---
    } else if (allChats.length > 0) {
        // Fall: Chats wurden gefunden, aber firstChatId ist aus irgendeinem Grund null (sollte nicht passieren, wenn allChats > 0)
        console.log('Chats gefunden, aber keine ID für den ersten Chat. Überspringe Interaktion.');
    } else {
        // Fall: Keine Chats gefunden, die Logik oben hat schon eine Meldung + Screenshot gemacht.
        console.log('Keine Chats gefunden, daher keine Chat-Interaktion möglich.');
    }


    const finalScreenshotPath = 'kaufmich_final_ansicht.png'; // Allgemeinerer Name
    console.log(`Mache finalen Screenshot als '${finalScreenshotPath}'...`);
    await page.screenshot({ path: finalScreenshotPath, fullPage: true });
    console.log('Screenshot gespeichert.');

    await new Promise(resolve => setTimeout(resolve, 3000));
    await browser.close();
    console.log('Browser geschlossen. Skript beendet.');
}

loginLoadAllChatsViaScrollAndSendTestMessage();
