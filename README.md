# Notesmith

Note-taking app for iPhone, iPad and the computer, with handwriting, photo descriptions and files on the page.

It's a free web app that you install to the Home Screen, or as an app on a Windows or Mac computer. There's no account, no server and no subscription: your notes, photos and files stay on your device.

## What it does

- **Daily journal** (📅 Today): a page for each day, for day-to-day notes and tasks, written in Markdown.
  - On a computer, Notesmith opens on **today's page**, ready to type (turn it off in ⋯ › *Open on today’s journal*).
  - **Today is for the project you had open last.** You see its lines, its tasks from earlier days, and its action items, and what you write is filed under it by itself. **🏗** under the date changes the project, or shows **All projects**; *3 more lines outside it* and *4 more in other projects* show those too. It's still one page for each day, on every device.
    - Give a line to another project with the button by it (it leaves this project's day; Undo brings it back), or file all of a day's other lines at once: ⋯ › **File the whole day under a project**.
    - What you print, send, copy or save is what's shown. 🔍 on the day looks in the project first.
  - One line at a time, like an outline: **Enter** starts the next line, **Tab** / **Shift+Tab** indents or outdents (with the lines under it), **Alt+Shift+↑/↓** moves a line, **Shift+Enter** a new line within a line, **Esc** stops writing.
  - **Tasks:** start a line with `TODO` or `[ ]`, or press **Ctrl+Enter** (again for done, again for a plain line). Tick the box to finish one. A task's next line is a task too; Enter on an empty one makes it a plain line.
  - **Tasks still open from earlier days** show on today's page. Tick one there and it's done on its own day.
  - **My action items:** the open action items you're responsible for, from every meeting, show on today's page too, by target (what's overdue in red, what's on hold last).
    - The first time, today's page asks *Whose notebook is this?* Pick your name. It goes on the notebook's label; tap it there, or ⋯ › **Notebook owner**, to change it or to add other ways it's written (*J. Doe*).
    - Each item shows as it stands at the last meeting it was in: once, however many meetings it's been carried through. Give it to someone else and it goes; give one to yourself and it comes.
    - **Tick one** and it's closed in that meeting (Undo opens it again). **Tap its words** to open its meeting at it.
    - A next action given to you shows under its item, or with an → when the item is someone else's. At the next meeting it's an item of its own, with a box to tick.
    - It lists the meetings that are on the device you're using (meetings don't sync). The name is in the backup.
  - Markdown: `#` headings, `**bold**`, `*italic*`, `~~struck~~`, `` `code` ``, links, `[[Page]]` (opens, or makes, the note with that title) and `#tag` (searches for it).
  - **Waiting on others:** under your own, the open action items everyone else is responsible for, from every meeting, the latest first. It shows once the notebook has its owner's name.
    - **By person** or **By project**, or **Overdue only**. Tap an item to open it in its meeting. Closed there, it's off the list.
    - **✉ Follow up** writes an email with everything that person owes you, by project, with the dates. Look it over, change it, then **✉ Draft in Outlook**. Nothing is sent until you press Send there. What's on hold is left out, and a meeting's notes are never in it.
      - **The Windows program** makes a draft in the classic Outlook, addressed, with your signature, kept in *Drafts* and open to send. Without it, the email opens in the program Windows uses for email.
      - **On iPhone and iPad** it opens in the Outlook app. **Other email app** uses the one your device is set to.
    - **Each item says when it was last followed up.** That's the day a draft was made; the message that says so has Undo.
    - **Tap a name** to keep their email address, and to put two spellings of one name together (*M. Lopez* is *Maria Lopez*). Addresses and follow-ups sync to your other devices, in your own Drive or OneDrive, and are in backups.
  - **‹ ›** go to the day before or after (or **Alt+←/→**), and the date opens a calendar. A day you didn't write on isn't kept.
  - The days stay out of the list of documents, but search finds them.
- **Every meeting on one page.** **👥 Meetings**, beside Today, has each kind of meeting you hold, on every project.
  - **Each row says** when the next one is, whether the last minutes were sent, and how many items are open and late. The next date comes from its agenda, or from *Next meeting* in the last minutes.
  - **Internal or external.** Pick it when you name a new series, or tap the label on the row to change it. Until then Notesmith goes by the name (*OAC*, *Subcontractor coordination* and *Design* are external). The page can show just one of them, **by project** or **by date**.
  - **Minutes sent:** external meetings show *Minutes not sent* until you mark them. Tap the label, or the minutes' ⋯ › **Mark the minutes as sent**. Notesmith can't tell by itself that an email went out. After sharing the minutes, or making the email in Outlook, it offers **Mark as sent**.
  - **Tap a meeting** for its past minutes and open items, and **＋ Next meeting**. If the next agenda is started already, the button opens it.
  - **＋ New meeting** starts the next one of any series, or a new kind.
  - **📅** puts the next meeting on your own calendar (see *On your own calendar*, below).
  - One with no next date and nothing open, last held more than 60 days ago, is under **Show finished meetings**.
- **Brief me before a meeting.** One short page to read on the way in, put together from your own notes. Nothing is sent anywhere.
  - **You said you'd:** your open action items and to-dos on the project, late ones first. **Late from others**, and what's **due by this meeting**, with who has it. **Keeps coming back:** items still open after three meetings or more.
  - **New since** the last meeting: items closed, RFIs answered, changes, site visits, emails, decisions, delays and your notes. Something from an internal meeting has a 🔒 when you're briefed for an external one, so it isn't brought up there.
  - **Open it** from **Brief me** on the project's page, on the Meetings page (meetings in the next week), or from a meeting's ⋯. Today has it at the top when the meeting is today or tomorrow. Tap anything to open it where it was written. **⧉ Copy** takes it as words.
- **A setup for each kind of meeting.** Set an OAC meeting or a team check-in up once, and every one after it starts filled in. **⚙ Kinds**, on the Meetings page, lists them all. Or tap a meeting, then **⚙ Set up this meeting**.
  - **On each project:** how often it meets, how long, where, who comes, and who gets the minutes, with their email addresses.
  - **The same on every project:** internal or external, its name and short name, its **standard agenda**, and whether its item numbers start with the short name (*OAC 15.01*).
  - **The next meeting** has the standard topics, and any other topic still open from the last one. A topic you closed stays off. If the minutes didn't set a next date, the usual one is suggested.
  - **Emailing the minutes** from the Windows program fills in who they go to. Elsewhere, the minutes' ⋯ › **Copy the addresses it goes to**.
  - **An internal meeting's** PDF, web page and copied text say *Internal, not for distribution*, once you've set it as internal.
  - **Kinds to start from:** OAC, subcontractor coordination, design team, pre-installation, team check-in, and buyout and scope, each with its usual topics. Change them as you like.
  - **Renaming a kind** renames it on every meeting of it. The documents keep their titles.
- **▶ Run the meeting.** A clean screen, one topic at a time, with big buttons for what you need to catch.
  - It's on the page of today's meetings, and of an agenda that isn't minutes yet. For any other meeting: ⋯ › *Run the meeting*. An agenda becomes the minutes, with a copy kept as it was.
  - **Before you start:** mark who's here, and see what's open from earlier meetings. Put an item under its **topic**, and it comes up when you get there, at this meeting and the next ones.
  - **On a topic:** its open items (tap the circle to close one, or its words for everything on it), and its notes. **＋ Action item** asks what, who and when. **＋ Decision** asks what was decided and who approved it, and goes in the topic's notes, with *Decision* in bold. **＋ Note** starts a new bullet.
  - **On an iPad** you write with the Pencil as on any page: the paper under *Notes* is the topic's, and Enter and the handwriting pad are at the bottom.
  - Tap *Topic 2 of 6* to go straight to another, or to add one. **Wrap up** shows what's new and sets the next meeting. **✓ Finish** opens the minutes.
  - **✕ Close** goes back to the page, and **▶ Back to the meeting** picks it up again.
- **A page for each company.** Everything about one sub or vendor, on every project: what they owe you, its people, the meetings they came to, and their files.
  - It's made from who comes to your meetings: a company shows up when it's written next to someone's name. *Apex Electric* and *Apex Electric, Inc.* are the same one.
  - Open one from a project's **People**, by searching for its name, or from ⋯ › **🏢 Companies**, which lists them all.
  - **✉ Follow up** writes one email with everything they owe, by project. The ✉ next to a person is only for what that person owes.
  - Tap a person for their email address, **phone number** and company. On the phone and iPad, tap the number to call.
- **RFIs, submittals and changes.** Each project's page keeps your own list of them. It isn't connected to other software.
  - **RFIs and submittals:** who has each one now, and for how many days. What's late is first, then what's **your turn**. Change *Who has it now* and the days start again; where it's been is kept under History.
  - **When the answer is in,** pick *Answered*, *Approved*, *Approved as noted*, *Rejected* or *Withdrawn*, and it's closed. *Revise and resubmit* keeps it open and asks who has it.
  - **Changes:** what was asked for, its price, and whether it's approved. Under them: what's **not approved yet**, how many still need a price, and what's approved.
  - **Start one** with **＋ Add** on the project's page, or ＋ New › *RFI, submittal or change…*. In a meeting, use an action item's Notes › **Log it as**, or put the cursor on any line and use ⋯ › *Log an RFI, submittal or change…*. It remembers where it came up, and a tap goes back there.
  - **＋ A change from this,** in an RFI or submittal, starts a change that says which one it came from.
  - **Each has its own page** for notes, photos and files. They're found by searching, and sync like your documents.
  - **On Today:** the ones with you are in *My action items*, and the ones with others are in *Waiting on others* and in the follow-up email.
  - **⧉ Copy the log** copies the whole list as a table, to paste in Excel, Word or an email.
- **On your own calendar.** **📅** is by the next meeting (on the Meetings page, the project's page and in the meeting's own details). A due date has it too: tap the date on Today, or **▾** by an item's target.
  - The first time, pick the calendar you use: Outlook, Google Calendar, or the iPhone or iPad's own. Each device remembers its own. You look the event over and save it there.
  - On an iPhone or iPad, its own calendar is reached through Safari: tap **Add to my calendar** there.
  - If the date changes later, Notesmith says so and offers to put it on again. Delete the old one if it's still there.
- **A page for each project.** The **Projects** list, above your documents, has every project in use, the one last worked on first, with how many items are open and late. Tap one to open its page. So does the project's name on a document, a line, or in *Waiting on others › By project*.
  - **Nothing to set up:** it's put together from the documents that have the project, as they are now. A document gets its project in Document info.
  - **A project's documents are only in the project.** The list below Projects has what's in no project. Searching finds everything. To have them all in the list as well: the sort button › **Projects' documents here too**.
  - **Put a note in a project:** its ⋯ › **Move to a project…** (or take it out again). On a computer, drag it onto the project. If a note seems to belong to a project (its name is in the title, or it was in the same folder), the project's page offers it.
  - **＋ Add**, in the Projects header (or ＋ New › New project), adds a project before it has anything. While it's empty, its page can rename it or remove it.
  - **＋ Add documents**, at the bottom of the page, puts documents you already have in the project. It lists deleted ones that are still in Google Drive's trash too, and brings them back with their photos.
  - **Next meeting:** the agenda for it, or the day the last meeting set, with **＋ Start agenda**.
  - **Open items** of all its meetings, the latest first, whoever they're for. Tap one to open it in its meeting.
  - **Photos, notes, meetings, recordings and files:** the newest few of each, and all of them when you ask. ▶ plays a recording there. A file on an action item shows once, however many meetings it's been carried through.
  - **Meetings** are sorted by kind, each with how many there were, when the next one is, and what's open. Tap one for its latest minutes, then **All … meetings, items and topics** for the whole series.
  - **Project directory:** who's on the job, what they do, who they're with, which meetings they're in, and what each one owes. **✉** follows up on this project only. **Edit** (or a tap on someone) opens the directory, by company:
    - Tap a person to change them in place: name, role, company, phone, email, and other ways their name is written. **📞** and **✉** call or email them. **Take off this project** leaves what's been written about them.
    - **＋ Add someone** adds one. Someone who's on another project comes with what's known about them, and people from this project's meetings and action items are offered to tap. To add a whole list, copy it from Excel or an email and paste it in the name box: names, titles, companies, phones and emails are told apart.
    - **⧉ Copy** puts the directory on the clipboard as a table for Word, Excel or an email.
    - A title that was typed as the company (*Project Manager*) is read as their role. Agendas for meetings still to come show people as they are now (*Principal, LWCC*); minutes already written stay as they were.
  - **Checklists:** lists you write once and run on any project. **＋ Run one** (or ＋ New › **☑ Checklist…**), pick the list, say what it's for (*3rd floor slab*), **Start**. There are three to begin with: a concrete pour, a pre-installation meeting and a safety walk. **✎** changes one, **＋ Write a new list** makes your own (a line each; end a line with **:** for a heading).
    - **✓** or **✕** each line. **✕** asks what's wrong, who puts it right and by when, and makes an action item on the next meeting (its agenda is started if it isn't yet), or a to-do on Today. The line says where it went, and **✓ Closed** once it's closed.
    - **⋯** on a line: a note, *doesn't apply here*, change its words, take it off. **＋ Add a line** can keep it on the list for next time. Each one is a document of its own, with room for notes and photos under the list; it's copied, exported and searched like the others.
  - **＋ New note, 📷 Photo** and **🎙 Record** make things that are the project's already. Photos go on one note for the day; a recording gets a note of its own. **🔍** searches just this project (see *Search*, below).
  - **File a line under a project:** writing on a day or page, tap **＋ Project** by the line (or type `[[Maple St]]`). It shows in the project's notes, and a recording on it in the project's recordings. With only the project's name on a line, the lines under it are what's filed.
  - **Send a line to a meeting:** writing on a day or page, tap **→ Meeting** by the line (on a phone or iPad, **＋** in the bar › **Send to a meeting**) and pick the meeting. It's on that project's next agenda as an **action item** (a day on the line, like *by 1/6*, is its target) or a **topic**, with the lines under it as its notes. If the agenda isn't started yet, it is now, and it keeps up with the last minutes until you write on it. The line shows where it went: **→ OAC #15**, which opens it there.
  - **Decisions:** a line that starts with **Decision:** in any of the project's notes (a day, a page, minutes, an action item) is in the **Decisions** list on its page, the latest first, with who approved it, when, and where it was said. To fill those in: **＋** or `/` › **Decision** on a line of a day or page, **⋯ › ◆ Mark a decision** in a document, **＋ Decision** while running a meeting. **⧉ Copy the log** pastes it in Excel, Word or an email. The list is read from the notes: change the line and the list changes.
  - **Delays:** the same with a line that starts with **Delay:**, for what held the job up. The **Delays** list has the cause, the days lost, when, and where it was written, and adds them up: **Logged so far**, in all and for each cause. To fill those in: `/` › **Delay** on a line of a day or page, **⋯ › ⏱ Log a delay** in a document, or **＋ Add** on the list (it goes on Today). Days you don't know yet show as *How long?* **⧉ Copy the log** has the first one first, and the total. Delays that overlap are each counted in full.
- **Photos and sketches on Today and on pages.** They go right under the line they're about.
  - **Put one there:** on an iPhone or iPad tap the line, then **📷** at the top: take one or pick some. On a computer, paste a screenshot, drag a picture onto the line, or type **/photo**. **⋯ › 📷 Add a photo…** works everywhere.
  - **✏︎ Sketch (iPad):** **/sketch**, or **⋯ › ✏︎ Add a sketch…**, opens a sheet to draw on with Apple Pencil. A hand resting on the glass doesn't draw.
  - Tap one to see it large: **✎ Description** says what it shows (search finds it), **✏︎ Markup** draws on it, and what was drawn can be changed or taken off later, on any of your devices.
  - They're with the project's photos on its page, in a day or page saved as a web page, and go along when the line is sent to a meeting.
- **⚡ Quick note from any program** (the Windows program): in Bluebeam, Outlook or on a call, press **Ctrl+Alt+N**. A small box opens on the project you were last in: type one line, press Enter, and it's on Today. **Make it a task** (or Ctrl+Enter) makes it a to-do; Esc closes the box. Notesmith has to be open, minimized is fine. To use it with Notesmith closed, or change the shortcut: ⋯ (at the top left) › **⚡ Quick note from any program**.
- **✉ Emails, kept with the project:** drag an email out of Outlook onto a project's name in the list, or anywhere on the project's page. It becomes a note there: who sent it, to whom and when, its words, its pictures and its files, with the messages it answers under *Earlier in this thread*. Search finds all of it, and the project's page lists them under **Emails**.
  - Several can be dragged at once. One that's there already isn't added twice. A name over the email writes back to that person.
  - Dropped on Today or on a page, it goes in that one's project. Dropped on a meeting or an action item, it's attached there, as any file is.
  - **If your Outlook won't let go of it** (the new Outlook, or Outlook in a browser), save the email or drag it to the desktop first, then drag that file. Or **＋ From a file** on the project's page, or **＋ New › ✉ Email, from a file**, which also works on a phone or iPad. Notesmith reads Outlook's `.msg` and everyone else's `.eml`.
  - In the Windows program its files are kept in *Documents › Notesmith › Emails ›* the project, so they open in Bluebeam or Word and can go along with minutes. Logos in signatures, and programs (which Outlook blocks too), are left out.
- **A knowledge base, like Logseq.** A page for each thing worth remembering (a system, a trade, a product, a lesson). Pages link to each other, and each gathers everything said about it.
  - **Pages belong to a project.** One you make goes in the project you're working in (from its Today, its notes, its page). **🏗** under a page's title moves it, or makes it *a page for every project*. Two projects can each have a *Boiler* page: a link leads to the one in its own project, then to one for every project.
  - **📄 Pages**, beside Meetings, has the project's pages and those for every project (**🏗** there shows another project's, or all): type a name to find one or make it (Enter). In order of the latest, A to Z or the most linked, with your **favorites** (☆, at a page's top) first, and the names you've linked to that have no page yet: tap one to make it.
  - **Mentioned in**, under a page, has every line that says its name, from every meeting, action item, note, day, photo and log, the latest first, with the lines under it. What was said under a topic with the page's name is there too. So a new page starts with what your notes already know. On a project's page, its own project's lines show first; *more outside it* shows the rest. Tap a line to open it where it is, or show only meetings, action items, and so on.
  - **Other names:** ＋ Other names (under the page), or a line `alias:: DFB, heating plant`. Lines with one of them show too, and a link to one of them opens the page.
  - **`[[`** starts a link to a page: pick one as you type, or Enter makes a new one. Click a link to open the page. A **`#tag`** is a page too.
  - **Links work in notes, agendas and minutes too:** type `[[`, or press **[[ ]]** over the keyboard to link the word you're on (or the words picked); again takes the link off. With the cursor in a link, a button under it opens it. What you print, send or export has the plain words.
  - **Markdown works there too, as you type:** `**bold**`, `*italic*`, `~~struck~~`, `==highlighted==`, `# ` a heading, `[words](web address)`. Undo gives back what was typed.
  - **`/`** on a day or page lists what can go in: a to-do, a link, a date, a heading, a quote, a project… **A date** (`[[2027-01-05]]`) opens that day, and the day shows the lines that point to it.
  - **Fold** what's under a line with its ▾ (or **Ctrl+↑**; **Ctrl+↓** opens it). Each device keeps its own.
  - **On iPhone and iPad**, a row of buttons comes up while you write a line: in and out, to-do, [[ ]], a project, up and down, and ＋ for the rest (on the iPad, ⌫, Enter and ⌨ too: a line is for writing with the Pencil, and ⌨ brings the keyboard, as in a note).
  - **A project's pages** have a card of their own on its page, with **＋ New page**. A search with no page by that name offers to make one.
  - **Fact sheets:** tap **＋ Facts** under a page's name and say what it's about: Equipment, Material, Room, Trade, or a kind of your own. Its facts (maker, model, supplier, lead time) are then at its top: tap one to write it, and Tab goes to the next. Typed on a line, **Lead time:: 9 weeks** does the same.
    - **All of a kind in one table:** from a page's fact sheet, or **Pages › Fact sheets**. Tap a column's name to put them in its order, tap a cell to change it, and **⧉ Copy the table** to paste it in Excel or an email. **Change the columns…** says what every page of that kind has.
  - **🗺 The map:** every page of the project, and what each is linked to, at **Pages › Map** (or **⋯ › Show it on the map** on a page). A full line is a link you wrote; a dotted one, two pages named on the same line of a meeting or note. Tap a page to see what's around it, twice to open it.
  - **⋯ › Save as Markdown (.md)** saves a page or a day the way Logseq keeps them.
  - **A page** is written like a day: lines, tasks, Markdown. Under it, **Linked references** lists every line, on any day or page, that links to it (with the lines under each). Click one to go there. Rename a page (its title at the top) and every link that leads to it changes too.
  - **`((`** shows a line from another day or page, where you're writing: type a few of its words and pick it. Click it to go to the line. A line shown elsewhere has a count at its right: click it to see where.
  - **🔍 or Ctrl+K searches everything** (see *Search*, below).
  - ＋ New › **Page** makes a page too. Pages are in the list of documents, and can be filed in folders.
- **Links to files and folders on the computer** (the Windows program), on any day or page:
  - **Drag files or folders onto a line** (from File Explorer or Outlook's saved files) and it gets a link to each, by name. Or **paste a path**: in File Explorer, Shift+right-click › *Copy as path*, then Ctrl+V.
  - **Click a link** and the file opens in its own program (Word, Excel, Bluebeam…), or the folder in File Explorer. **Shift+click** shows it in its folder. A file that was moved or deleted says so.
  - The files stay where they are: the link is to the file itself, so it's always the latest version.
  - On the iPad the links show (and sync), and tapping one copies its path: they open from the computer.
- **Your notebook on every device** (☁ **Sign in**, at the top of the list): sign in with your **Google account** (Gmail), or a personal Microsoft account (Outlook.com, Hotmail), on the computer, the tablet and the phone, and each has it all: agendas, minutes, notes, the journal, pages, handwriting, photos and attached files, and your name, folders, projects and their people.
  - It's kept in your own Google Drive, in a folder **Notesmith** (rename or move it as you like), or in your OneDrive, in **Apps › Notesmith**. Notesmith can't see your email or anything else there, and there's no Notesmith server: each device talks to Google or Microsoft.
  - **With Google**, Notesmith shows a short code: *Copy the code and open Google*, paste it, choose your account and allow it. The device then stays signed in.
  - It syncs when Notesmith opens, a few seconds after you write, every minute while it's open, and when you come back to it. **☁ ✓** says it's synced; **☁ 12** that 12 photos or files are still going (keep Notesmith open); **☁ !** that it couldn't (it tries again) or wants you to sign in again. With no connection you keep working, and it catches up.
  - **Changed on two devices?** Both changes are kept: action items one by one, notes line by line, handwriting stroke by stroke. A line changed on both keeps both. A single thing changed on both (a title, a date) keeps the newer, and the older version of the document goes to the folder **older copies** there (⋯ › *Restore from a backup* reads it).
  - While you're typing, the page isn't touched: the other device's changes wait until you stop.
  - **Photos and files:** documents of the last two months bring theirs; an older one's come when you open it. A file **linked** in the Windows program goes up as a copy, and again when it's saved, so you can read it on the tablet. Files over 100 MB stay on their computer.
  - **Deleting** a document deletes it everywhere (the bin in Google Drive or OneDrive keeps it a while). Its photos stay in the folder *files*. A document changed on one device while it was deleted on another is kept. If the folder there is deleted, or most documents vanish at once, nothing is deleted on your devices: it goes back up.
  - **Deleted by mistake:** ⋯ › **Recently deleted** lists the notes still in Google Drive's trash (30 days) and restores the ones you tick. With OneDrive, restore the file in its recycle bin and the note comes back by itself.
  - With a Microsoft account, the tablet and phone ask Microsoft again after a day away; when Notesmith opens that's a quick trip there and back. The Windows program stays signed in.
- **The list of documents, in detail:** a line each, in columns: its name, how many action items are open, and its date (a meeting's is the day it was held).
  - **The meetings of a series are together** under its name, by number: *45 Malta - Weekly Team Check-In*, then *#3*, *#2*, *#1*. Tap the name to fold them away. The agenda kept from before a meeting is under its minutes.
  - What a name repeats (its project, its series) isn't said twice. Rest the pointer on a line for its whole title, its attendees and when it was made.
  - Tap **Name** or **Date** to sort by it, and Date again for the oldest first. ⇅ has the other ways to sort.
  - Prefer the small pages, with a few of their words? ⇅ › **Cards**.
- **Folders** to file documents in, with folders inside folders.
  - **＋ Folder** makes one in the folder you're in (type `Projects / NHSQ` for a folder inside a folder). Folders show at the top of the list; tap one to open it, and **📁 All › Projects › NHSQ** above the list takes you back up.
  - File a document: **drag it onto a folder** (on a computer, or onto 📁 All to take it out), or tap **📁** under its date at the top of the page (or ⋯ › *Move to folder*). Undo puts it back.
  - A new document starts in the folder you're in. Notesmith opens on the folder you were in last.
  - A folder's **⋯**: a new folder inside it, rename, or delete (its documents move up a level, nothing else is deleted; Undo brings it back). A folder with a project's name leaves its documents in that project.
  - **Search looks in every folder**, and each card says where it's filed. Sort › *Every folder’s documents together* shows them all in one list.
 has a type: Scratch pad, Meeting agenda, Meeting minutes, Daily stand-up, Site visit notes, Note, or one you add (Punch list, say).
  - The list of notes shows each document's type, title and date created.
  - **Document info** (tap the type and date at the top of a page, or ⋯ › Document info) has the title, type, project and date created. Title, type and date are required; the project is optional.
  - A project you type is kept, so next time you pick it instead of typing it.
  - **✎ Scratch pad** starts a scratch pad in one tap, with no questions. **＋ New** starts any type and asks for its info first (Cancel makes nothing).
  - **Sort** the list with the button above it: date created (newest or oldest first), last edited, title, type or project. Type and project show the list in groups.
  - **Meeting minutes** have meeting details in Document info: **attendees** (name and company or role), purpose, location and next meeting, all optional.
    - **Each project keeps its people.** Saving meeting minutes saves the attendees to the project. The next minutes for that project offer them right away (tap one, or **Add everyone on the project**), and × takes someone off the project. People from other projects are suggested as you write a name, and **Same people as last meeting** copies the attendee list of the project's previous minutes. The action item owner picker lists the project's people too.
    - **Put attendees in your order:** drag a name by its ⠿ grip, or use ▲ ▼. The meeting box, the responsible party picker, exports and email follow that order.
    - The details show in a box at the top of the page (tap it to edit). The card shows how many attended, search finds meetings by attendee, and copy and export include the details.
    - **Action items**: number, closed ✓, action item, **responsible party**, **created** and **target**.
      - **Responsible party:** tap the field and the meeting's attendees (and the project's people) come up. Tap one or more, or write names with commas (*Paul, Dana Ruiz*).
      - **Created:** the day the item was added (change it by writing a date, like 12/3).
      - **Target:** a date (*12/3/26*, written or picked with ▾ › *Pick a date*) or words: ▾ offers **TBD**, **ASAP**, **Ongoing** and **Prior to 12/16 meeting** (the next meeting's date), or write your own (*Prior to 12/8 call*, *12/7 or 12/8*). Past target dates show in red.
      - **Notes under each item:** tap **▸ Notes** below an item to drop down its notes: its status (**Open**, **On hold**, **Closed**), what's new at this meeting, and, for items carried over, what was said at each earlier meeting (*#13 · 11/25 On hold: waiting on the architect*). Folded, it shows the status and the latest note.
      - **Topics, open or closed, with what was said before:** each heading of a meeting (Schedule, Budget and scope…) has an **Open** chip: tap it (or the heading › ✓ Close this topic) and it's **✓ Closed**, dealt with. The next meeting of the series gets the last one's topics, but the closed ones are left off (reopen it with the same tap). In a series, **▸ Earlier notes (2)** under a heading drops down, under this meeting's notes, what was written under that topic at the last two meetings, the latest first, each with **Open #2 →** to go there. **☰ Every meeting on this topic** shows its whole record, meeting by meeting; the series log (☰) lists every topic of the series, each opening its record. A section's notes start with a bullet (• then – and › with Tab), and *- * at the start of a line makes one anywhere. The minutes mark a closed topic *Closed*.
      - **Filter the action items:** tap a column's title. *Action item ▾* filters by status (Open, On hold, Closed) or by words (in the item, its responsible party or its notes); *Responsible party ▾* by anyone on the items (shared items count for each); *Created ▾* by the day (or at this meeting); *Target ▾* by Overdue, due in the next 7 or 14 days, no target, or words (TBD, ASAP…). A bar says *Showing 6 of 18* with each filter (✕ takes one off, **Clear filters** all). It only changes what's shown: nothing is changed, and the minutes have every item.
      - **Notes and next action:** ▸ Notes drops down a small form: **Status**, **Notes** (the discussion and status at this meeting) and **Next action**. Items carried over show their **History** above it, meeting by meeting. The notes are bullets: they start with •, **Enter** gives the next bullet, **Tab** makes a sub-bullet (– then ›), **Shift+Tab** or Enter on an empty bullet goes back out, and *- * at the start of a line makes a bullet. On the iPad, the key bar's ⇥ ⇤ and • List keys work there too.
      - **Attachments (what was provided):** under the notes, **📎 Attach…** or drop files on an item's notes form: the transmittal, the signed sheet, the email, whatever shows why it's closed. Each one opens from its name; × takes it off (with Undo). Folded, the item shows 📎 and how many. In the Windows program they're linked where they are, and **Save as a PDF** keeps a copy of each inside the PDF, next to the item: whoever gets it clicks the 📎 to open or save the file (it's in the PDF's attachments list too). **Email the minutes** attaches them as well. Exports show them as cards in the item's notes; the item's history shows what was attached at each meeting.
      - **The next action becomes the next action item:** when the next meeting in the series is made, an open item's next action becomes its follow-up item, numbered under it: **1.02**'s next action becomes **1.02.01** (1.02.01's becomes 1.02.02). Under the next action: its **Created** day (the day of this meeting, so each follow-up has its own) and its own **Target** (a date, or ▾ TBD, ASAP, Ongoing, Prior to the next meeting), which becomes the follow-up's target, and its own **Responsible** party (written, or ▾ picked from the attendees; left empty, it's the item's), which becomes the follow-up's responsible party. It's carried over like any item and keeps its number; the notes and next action stay in 1.02's history. **Add it now** makes it during the meeting.
      - **Put items in your order:** drag an item by its number (a follow-up moves with its item), or Alt+↑ / Alt+↓. Numbers never change, and the order carries over to the next meeting.
      - Enter starts the next one (in a follow-up, the next follow-up), and × deletes one (with Undo). Long items wrap.
      - Dropping notes down, checking items off and Ctrl+Z keep the page where it is.
      - **A bar that drops down:** the action items sit under a bar (*Action items · 3 open · 2 from earlier meetings*). Tap it to show or fold the table; it stays as you left it. **＋ Add** adds one.
      - **Under your heading:** when the agenda has a heading like *Last week's action items*, *Action items*, *Open items* or *Old business*, the bar goes under it. Or tap any heading › *Put the action items here* (or *Move the action items to the top*). The export, PDF and copy put them there too.
      - **▦ Cards:** the same items as cards, like a Planner board or To Do. **☰ List** goes back, and each device stays on the one it was left on. Nothing about the items, the minutes or the exports changes.
        - **Columns by status** (Open, On hold, Closed), **by person** (you first; what two people share is under both) or **by target** (Late, Next 7 days, Later, No set date). On a phone and in the side pane they're one list, with what's closed folded up.
        - **A card** has the item's number, words, next action, who and when, and how many notes and files. *From #13* is one still open from an earlier meeting; a late date is red. **The circle closes it** (with Undo).
        - **Tap a card** to open it with everything on it: history, status, notes, attachments and the next action.
        - **Drag a card to another column** to change its status or who has it, or up and down its own to put it in your order. With a finger, hold it first. Dates are changed on the card.
        - **＋ Add** at the foot of a column: write it, Enter, and the next. Under a person, it's theirs. Files dropped on a card are attached to it. **Filter ▾** has the same filters as the list.
      - **⇥ Side pane:** the action items open in a pane beside the page (from the bottom on a phone), to add to as the meeting goes, with **＋ Next meeting in this series** at the bottom to start the next meeting and carry them over. *Done* puts them back on the page.
      - The card shows how many are still open. Search, copy and the export include them.
  - **Meeting agendas** start with numbered items: **Safety, Schedule, RFIs, Submittals, Change orders, Open items** and **New business** (rename, add, move or remove them like any section, and ⋯ › *Start new “Meeting agenda” with these sections* makes your own list the usual one).
    - An agenda has the meeting's details too, with its **date and time**. Pick a project and the date is filled in from the next meeting its last minutes set.
    - Drop the files for each item under it (see *Files on the page*), so they're there when the item comes up.
    - After the meeting, **✓ Convert to minutes** (under the agenda's date, or ⋯ › *Turn into meeting minutes*) makes the same document the minutes: its items, notes, files, attendees and action items stay (Undo takes it back).
    - **The agenda is kept as it was.** Converting saves a copy of the agenda first. It's in the list (marked *As it was*), linked from the minutes (**📄 The agenda, as it was**, under the date, or ⋯), and in the series log beside its meeting. It only reads: nothing on it can be changed, and **Open the minutes →** goes back.
    - The copy and the export number the items, and list every one, even those with nothing written under them.
  - **Meeting series** (like Procore's Meetings tool): the meetings of a project are a series, so each one picks up where the last left off. Name a **Series** in Document info (*OAC Meeting*, *Subcontractor coordination*) to keep several series on one project apart.
    - Meetings are **numbered** (#1, #2…). Pick the project and series (tap its chip) and the next number and a title (*OAC Meeting #14*) are filled in.
    - **Action items are numbered by the meeting they were raised in**: 14.01, 14.02… and keep that number from meeting to meeting.
    - **Open items carry over.** A new agenda or minutes in a series starts with every action item of the last meeting that isn't closed, at the top, under **Review first: open items from earlier meetings**. Go over them before starting: set each one **Open**, **On hold** or **Closed**, write an update for this meeting, and see its history (*Raised at #12 (Nov 18) · #13: On hold, waiting on the architect*). New items go under **New action items**. Closed items stop there; the earlier minutes stay as they were.
      - × takes a carried item off this meeting (it isn't offered again). If an item is reopened in the meeting before, **Bring in** adds it.
    - ⋯ › **Next meeting in this series** (or ＋ Next meeting in the series log) makes the next agenda: the next number, the date the last meeting set, the same people, place, purpose and agenda items, and the open items to review.
    - **Attendance:** in the minutes, tap a name to mark it **Present**, **Absent** or **Remote** (or ✓ *Mark the rest present*).
    - ☰ **Series log** (on the action items, or ⋯): every meeting of the series, and every action item with its owner, due date, status and the last meeting it came up at.
    - Copy, export, PDF and email list the open items from earlier meetings apart from the new ones, and who was present.
    - **What's new and what isn't:** beside each item, under **This meeting**, is what was written at this meeting (or *No update at this meeting*). Under it, in a gray band, **Previous meetings** has the notes of the last two meetings, each by its number and date, with their bullets. Older ones are named by meeting. Under the item's name is the meeting it was raised at.
  - The type, project and meeting details are saved with the document, for the Word / PDF export.
- **Clue tracker** (＋ New › Games): a detective's sheet for the board game.
  - Every suspect, weapon and room against each player, in seating order. Tap a box to cycle ✗ / ✓ / ? / blank.
  - **✓ Marks / ✎ Notes:** in Notes, tap a box to open its notes on the side: beside the page on iPad, from the bottom on iPhone.
    - Write a thought, as long as you like, and tap **＋ Add** (or Enter). Keep adding. Each one shows when it was added, and after which suggestion (T3).
    - On iPad it opens with a ruled pad at the bottom, ready for the Pencil: your handwriting turns into text (Scribble), at the cursor on the same line, as on the page. **Clear** empties it. With ⌨ on (and on iPhone) it's a field to type in.
    - The **last suggestion** is shown above it while you write, with this box's card or player underlined. Tap it to see it on the grid.
    - ✎ changes one, and × deletes it (with Undo). Tap another box and the side follows it. ✗ ✓ ? mark the box from there too. **Done** puts it away, keeping anything not yet added.
    - The box shows its latest thought, up to two lines, and how many there are. Each card's **Notes** cell opens the same way, for notes about the card.
    - Notes are saved, searchable and undoable. The copy and the export include them.
  - It works out what it can, shown as faint marks:
    - your other cards, once yours are marked
    - a card someone has is nobody else's
    - a player's full hand leaves the rest of their column empty
    - whoever passed on a suggestion has none of its cards
    - whoever showed a card has the one still possible
    - the card nobody can have is in the envelope
  - The answer panel shows Who / What / Where as they're found. Rows that can't all be true turn red.
  - **Suggestions log** (＋ Log): who made it, the three cards, and each player's answer, asked in turn going round: ✗ No card or ✓ Showed. Tap ✓ by whoever showed and the players before them are marked ✗ (the ones after weren't asked), or tap **Nobody could**. Nothing is assumed: it asks if you leave it blank. "Who made it?" starts on the next player.
    - You asked: which card you saw. You showed one: which card you showed (only your cards can be picked, and it says when the asker has seen one from you before, so you can show it again and give nothing away).
    - **On the grid:** a suggestion's turn (T2) sits in the boxes of whoever showed a card, in each card it could be; it turns green in the box once it's known which. In your column, letters show who has seen each of your cards.
    - **By player:** what each player has shown and to whom, when they couldn't show a card, how many of their cards are known, and who has seen each of your cards. Tap one to see it on the grid.
    - Each is numbered (T1, T2…) with who passed ✗ and who showed ✓, and what it tells you, kept up to date as you mark the grid: "Cat has the Rope or the Library", "Cat showed the Library (worked out)", "Nobody but Bob has any of them".
    - **Unresolved** lists only the ones where it isn't known yet which card was shown.
    - Tap one to light up its three cards on the grid, with whoever showed outlined. ‹ › step through them, and × puts it away.
    - ✎ edits one, and × deletes it (with Undo). The copy and the export include the log.
  - **Players & cards** sets the players, the cards in each hand, and the edition (Classic, since 2016, Cluedo UK, or your own list).
  - **New game** starts a fresh sheet with the same players. The page below is free for notes.
- **Seven looks.** The list's **⋯ › Look…** shows them, and a tap puts one on. Each device keeps its own, so the laptop can be in one and the iPad in another. Notes, exports and emails don't change with it.
  - **Office** (what it starts in): light and plain, with one blue.
  - **Jobsite:** a dark side, tighter rows, and on a project's page its numbers across the top (overdue, open items, RFIs and submittals, days lost) with tabs under them.
  - **Fine paper:** ivory, a book's type, hairlines and no boxes.
  - **Night:** dark, with one amber. Ink and colors are shown lighter so they can be read; what's saved is the color you picked.
  - **Drawing sheet:** square corners, black lines, numbered sections, and a title block along the bottom (the project, the document, its date, who keeps it, and the meeting's number).
  - **Worn notebook:** a worn leather cover with stitching, yellowed pages with grain, an old coffee ring and faded rules. It ages any paper and ink a note uses.
  - **Classic notebook:** a cloth cover and cream lined pages with a red margin line. Change the cover's color in the same ⋯ menu.

  In the first five, a phone has **Today, Meetings, ＋, Projects and Pages** along the bottom. A note you never picked a font, ink or paper for takes the look's own; what you did pick stays, in every look.
- **Fonts and colors.** Tap **Aa Style** in a note to choose:
  - **Font:** Noteworthy, Bradley Hand, Snell Roundhand, Marker Felt, Chalkboard, American Typewriter, Georgia, Times New Roman, Baskerville or Helvetica. All are built into iPhone and iPad, so nothing downloads.
  - **Font size:** 12 to 48 pt (A− / A+ or pick one).
  - **Ink color:** navy, blue, black, red, green, purple, brown, sepia or iron gall.
  - **Lined paper** and **Graph paper:** below.
  - **Colors:** a plain paper in cream, white, yellow, pale green, pale blue or aged parchment, with **Lines:** ruled, grid, dots or plain.
  - **Line spacing:** Narrow (the usual: lines close together, so more fits on the screen), College or Wide.

  The first choice of font, ink and paper is the look's own (*Office's own*). New notes start with what you picked last.
- **Lined paper and graph paper.** In **Aa Style**, for notes, minutes, agendas and the scratch pad. Each note can have its own. What you type sits on the lines, and they go to the bottom of the page.
  - **Notebook**, **Legal pad** (a double red margin), **Engineer's pad** (faint squares behind the lines) and **Fine lines** (no margin).
  - **Meeting pad:** a column on the left with a box beside each line, for who said it, a time or a price. Write in it with the Pencil or type in it. Enter goes on to the line, ↑ and ↓ to the next box. It stays beside its line as you add and take out others, search finds it, and it isn't in minutes or agendas you send out.
  - **Field book:** lines on the left, squares on the right. Sketches and photos go on the squares, beside what you wrote. On the iPad, tap the squares with the Pencil to draw there. On a phone it's all lines.
  - **Graph paper:** ⅛″, ¼″, ½″ and 1″ boxes. The ⅛″ and ¼″ ones have a darker line every inch. The boxes are their real size on an iPad and an iPhone. A computer can't tell how big its screen is: **Check with a ruler…** (under the graph papers) shows a ruler to match with a real one, once for each computer. Saved as a PDF or printed at 100%, they're their real size too. (Saved, the lined papers keep their color and margin, without the lines.)
  - The **✍︎ Write** pad on the iPad has the note's paper, as much bigger as your writing is, so two boxes drawn there are two boxes on the page.
  - **Today and pages:** ⋯ › **Paper…**. Every day shares one (each device its own), and a page has its own. They start with no lines.
- **Forms use the keyboard.** In Document info and New document, tapping a field brings up the keyboard (you can still write in it with the Pencil).
- **Each device its own way.**
  - **iPad: writing with Apple Pencil, always on.** The on-screen keyboard never comes up by itself; write with the Pencil, or tap **⌨** when you want the keyboard. The next time Notesmith opens, it's back to the Pencil.
  - **iPhone: typing and recording.** No ✍︎ Write, no Pencil area and no handwriting settings. The bar at the bottom has lists, indent and bold instead of the keys the phone's keyboard already has. On a day or page, **＋ New line** starts a line under the last one.
  - **Windows (or any computer): typing.** No ✍︎ Write here either.
  - Handwriting from the iPad shows on all of them, and **⋯ › Convert to text** works everywhere. It's drawn and changed on the iPad.
- **Writing goes where the cursor is.** Handwriting turned into text lands at the blinking cursor, on the same line, wherever on the page you write it. Only Enter starts a new line. Tap to move the cursor.
- **Export names:** a web page, PDF or emailed PDF is named by the date (the meeting's, or the day the document was made), the project and the title: *2026.12.09 - 45 Malta - Weekly Team Check-In*.
- **Bold, italic, underline**, with Word's keys (⌘ instead of Ctrl on a Mac or an iPad's keyboard), or **B**, **I**, **U** on the key bar. They work in the page, in a meeting's sections, in an action item's notes, and in the journal (as Markdown):
  - **Ctrl+B** bold, **Ctrl+I** italic, **Ctrl+U** underline, **Ctrl+Shift+X** struck through, **Ctrl+Alt+H** highlight. With nothing selected: the word the cursor is in, or what you type next.
  - **Ctrl+]** and **Ctrl+[** (or Ctrl+Shift+> and <) bigger and smaller, **Ctrl+Space** clears the formatting, **Ctrl+Shift+L** makes bullets.
  - **Ctrl+Alt+C** copies only the formatting of what's selected, and **Ctrl+Alt+V** puts it on something else.
- **Copy and paste with the formatting.** What you paste from Word, Outlook, Excel, Google Docs or a web page keeps its bold, italics, underline, color, highlight, sizes, links, bullets and numbering. What you copy goes to Word or an email the same way, with real lists. **Ctrl+Shift+V** pastes only the text. A table comes in as lines with tabs between its cells, and the note's own font is used. **⋯ › Copy the whole note** copies all of it, with a meeting's action items as a table.
- **A long space bar** on the key bar, beside Enter, puts a space at the cursor: in the page, the Clue notes pad, an action item or the title. The writing you add next carries on after it.
- **Finger taps:** tap with **two fingers to undo**, **three fingers to redo**, in a note and on the handwriting pad.
- **Undo on a keyboard:** **Ctrl+Z** undoes and **Ctrl+Y** (or Ctrl+Shift+Z) redoes, the same as ↶ and ↷ at the top of the page (⌘Z on a Mac or an iPad keyboard). Right after deleting a note, Ctrl+Z brings it back.
- **Hide the notes list** on iPad with the sidebar button at the top left of a note, so the page fills the screen.
- **Type, or write with Apple Pencil.** The text area works with iPad **Scribble**, so writing with the Pencil becomes typed text as you go. Turn it on in **Settings › Apple Pencil › Scribble**. The on-screen keyboard stays down; **⌨** brings it up.
- **Lists.** Use **• List** and **1. List**, with **⇥** to indent and **⇤** to outdent (up to 8 levels deep). **↵** starts the next item, and ↵ on an empty item moves out one level. Bullets go • – › by level, and numbers go 1. a. i.
- **Handwriting kept as ink (iPad).** Tap **✍︎ Write**, write big on the ruled pad, then **✓ Place**. The ink is shown small (S, M or L) in the note.
  - Once a Pencil has been used, fingers scroll the pad instead of drawing, so a resting palm leaves no marks.
  - Tap the ink to edit it.
  - **⋯ › Convert to text** turns it into typed text, or keeps the ink and adds text to make it searchable.
- **Photos with descriptions.** Tap **📷 Photo** to take a photo or pick from your library. You're asked for a description when you add one photo (you can turn this off).
  - Tap a photo to open the viewer: swipe between photos, pinch or double-tap to zoom, edit the description, **Markup** (pen and arrows), **Save / Share**, or delete.
  - Markup keeps the original photo, so your marks can be changed later.
  - **Resize a photo:** drag its ⤡ corner (with a finger or the Pencil), or tap the corner (or ⋯) for Small, Medium, Large, Full width or Auto. Undo takes a resize back, and the export keeps the size.
  - Photos are numbered in the note (Photo 1, Photo 2…). The export numbers them too, and ends with a **photo log**: each photo's number, description and when it was taken.
  - Photos are shrunk to at most 2560 px and saved without location data.
- **Sections.** Site visit notes start with **Weather, On site, Work in place, Issues, Safety** and **Follow-up**, and daily stand-ups with **Yesterday, Today** and **Blockers**: headings on the page, each with a hint and room to write below it with the Pencil.
  - Tap a heading to rename it, add a section below, move it up or down, or remove it (the heading alone, or the section with what's in it, with Undo).
  - ⋯ › **Add a section** works in any document. **Start new “…” with these sections** makes a document's sections the ones every new document of its type starts with, for any type, your own included. **Start new “…” with the usual sections** goes back.
  - The export and the copy show the headings, and leave out sections with nothing in them.
- **Files on the page.** Drag files from the computer onto a page (or 📎 **File**, or ⋯ › *Add a file*). A line shows where they'll go, and which section or agenda item they'll be in. Each file shows right there, in a box of its own:
  - **PDF** in the browser's viewer (click into it to scroll and zoom; until then the wheel scrolls the page), **Excel** (.xlsx) as a grid with its sheets, column letters, row numbers, number and date formats and merged cells, **Word** (.docx) with its headings, lists, tables and pictures, **CSV**, **text**, **pictures**, **video** and **sound**. Other files show their name.
  - **Live, in Edge or Chrome.** A dropped file stays linked to the file on the computer. Edit it in its own app (Excel, Word, Bluebeam…) and save: within a couple of seconds the page shows the new version and says *Updated*. The sheet you were on and where you'd scrolled stay put. After the browser is closed and opened again, it may ask once to **Allow** Notesmith to open the file (Chrome and Edge can remember that: *Allow on every visit*).
  - **A file hangs under its line.** Drop a file after a line and it sits indented under it, in line with that line's text (under *• Open items on the G703 Review Notes*, say); the line shows *Under “Open items on the G703…”* as you drag. Dropped on an empty bullet, the file takes its place. Drag a file already on the page by its colored badge (XLS, PDF…) to move it under another line. ⋯ › *Line up with the margin* (or *Indent under the line above*) changes it. The export and copy keep it under its line.
  - The box is compact: folded to its name, it takes one line of the page.
  - Moved, renamed or deleted: the page says so and shows the last version it kept; **Find it…** links it again.
  - Other browsers, and iPhone and iPad, keep a copy of the file instead. ⋯ › *Replace with a newer version* puts in a new one.
  - **⤢** (or the file's name) opens it big, over the whole window; Esc closes it. The ⋯ menu sets its size on the page (Small, Medium, Large, or just its name), links it to a different file, saves a copy, moves it, or takes it off the page (the file itself isn't touched).
  - Notesmith only ever reads the files: a preview is built from the file's contents and nothing in a file runs. The copy and export list the files by name, and a backup carries each file's last version, up to 25 MB each.
- **A big area to write in, on the journal and pages (iPad).** Under the day's lines there's a large lined area to write in with Apple Pencil (Scribble), as much as you like. What's written there goes on the day (or page) as new lines when you tap **↵ Add**, press Return, or tap anywhere else; each line written is a line of the day (Shift+Return starts another line in the area).
- **🎙 Record sound** (a meeting, a site walk, a thought): **🎙 Record** in the toolbar (on the iPad, 🎙 at the top; or ⋯ › 🎙 Record sound). A bar shows the time and how loud it is, with **Pause**, **Stop** and ✕ (throw it away). Stopped, the recording goes on the page as a sound file named for the note (*OAC Meeting #14 – recording 2026-12-10 10.02.m4a*) and plays there. On a day or a page (📅 Today…), it's a line of its own that plays there, and goes to your other devices; its ⋯ renames it, moves it up or down, saves or shares a copy, or deletes it. Tap beside it (or **＋ New line**) to write under it; a recording is never written in by accident. In the Windows program it's saved in **Documents › Notesmith › Recordings** and linked like any file, so it goes with the minutes by email and in the PDF. What's recorded is kept every few seconds: if the app closes or the iPad sleeps mid-recording, Notesmith offers to keep it the next time it opens. The iPad keeps its screen on while recording; it can't record with Notesmith in the background.
- **📝 Recordings typed out** (by the Windows program, for every device): under a recording on the laptop, tap **📝 Type out what was said** once. It downloads the speech files (524 MB, one time), and from then on recordings made in Notesmith, on any of your devices, are typed out there by themselves and the words sync. The sound isn't sent to any speech service: the laptop does it. A sound file you added yourself is typed out when you ask.
  - **What was said** is under the player, folded to its first words. Opened, each line has its time: tap one and it plays from there. With a line picked: **＋ To-do** or **＋ Note** (on a day or page), **＋ Action item** or **＋ Notes** under a topic (in an agenda or minutes), and ⋯ to fix the words (a name that's wrong is fixed wherever else it was said in that recording), copy, or type it out again.
  - It gets names and trade terms wrong now and then, so read it against the sound before it goes in the minutes.
  - **Search** finds what was said (🎙 and the time) and opens the recording at that line.
- **👥 Who said it:** the laptop tells the voices in a recording apart while it types it out, and the lines show whose they are: **Voice 1**, **Voice 2**… Tap one to name it, once, and it's that person in all of the recording. The people who came to the meeting are offered first, then you, and the others on the project; **▶ Hear them** plays a bit of that voice. Names can be given on any device, and they sync.
  - **＋ Notes** and **＋ Note** then begin with the name (*Mike Ruiz: We'll price the wider door by Wednesday.*), **Copy it all** says who's talking, and search finds what someone said about something.
  - It can mix people up when they talk over each other, or say only a word or two: pick the line, then ⋯ › **Someone else said this…**. One person heard as two: give both the same name.
  - A recording typed out before this has **👥 Tell who said what** under it, in the Windows program (one more download, 36 MB, if that laptop typed recordings out already). Words you put right stay as you put them.
  - It's all done on the laptop: the sound isn't sent anywhere, and nothing about a voice is kept but its number in that recording and the name you gave it.
- **▶ Hear the moment you wrote something:** write while it records (a day, a page, notes in an agenda, action items). Afterwards the line has **▶ 0:12** (in an agenda or minutes, when the cursor is on it): tap it and the recording plays from a few seconds before you wrote it. What you wrote is listed among what was said too (✎). It works without the typing out, on every device.
- **Search shows the very lines your words are on**, the latest first: in a project (**🔍** on its page), or everywhere (**Ctrl+K**, 🔍 on a day or page, or type in the list's search box and press Enter).
  - It looks in the minutes, topic by topic, action items and their notes, notes, pages, journal days, photo descriptions, file names, RFIs, submittals and changes, and the text added to handwriting.
  - **Tap a line** and its document opens there, with the line lit up. Open the search again and it's as you left it.
  - **Meetings, Action items, Notes & pages, Photos & files** show one kind. An item carried from meeting to meeting shows once, as it stands now.
  - Several words: all of them, in any order. A topic's name or who an item is with counts too. In quotes, *"gas only"*, they're found together.
  - In a project, it finds the lines filed under it on days and pages too.
- **🎧 Focus music.** The 🎧 button at the top (or ⋯ › 🎧 Focus music) plays a YouTube video in a small player in the corner while you work: focus music to start with, or any YouTube link you paste (a video, a live stream or a playlist), kept to pick again from 🎧. It loops, keeps playing as you go from note to note, ▾ folds it down to its bar (the sound goes on), ⏸ pauses, ✕ stops it. It needs the internet; on the iPad, tap play in the player if it doesn't start by itself.
- **Undo / Redo** for every change. Deleting a photo or a note offers **Undo**.
- **A reminder to back up.** Your notes are only on this device. When something has changed and the last backup is a week old, a note on the list says so: **Back up now** saves a copy (to Files, say), and **Later** asks again tomorrow. The ⋯ menu says when the last backup was, and turns the reminder off.
- **Export** a note as a web page with its photos and handwriting. Open it and use Print › Save to PDF to get a PDF. **Copy the whole note** is there too, for Word or an email (a journal day or a page: **Copy as text**).
- **Back up all notes** to one file, and **restore** it on the same or another device (⋯ menu in the list).
- **Works offline** once it has been opened.

## Put it on your iPhone and iPad (free)

1. **Publish it with GitHub Pages.** On GitHub, open the repository's **Settings › Pages**. Under *Build and deployment*, set *Source* to **Deploy from a branch**, pick the branch (`main`) and the folder **/ (root)**, then **Save**. After a minute the page shows the address, like `https://<your-user>.github.io/Notesmith/`.
2. **Install it.** On the iPhone or iPad, open that address in **Safari**. Tap **Share › Add to Home Screen**. Always open Notesmith from the Home Screen icon.
3. **Back up now and then.** Use ⋯ › *Back up all notes* and save the file to iCloud Drive or Files. Safari keeps the app's data on the device, but a backup is your safety net if the app or Safari's website data gets deleted. Signed in with Microsoft (☁), your notebook is in your OneDrive too, and the reminder to back up stays quiet.

GitHub Pages is free for public repositories.

## The Windows program (recommended on a computer)

Download **Notesmith-Setup** from the [latest release](https://github.com/lugoismael711-boop/Notesmith/releases/latest) and run it. It installs for you alone (no administrator rights), with Start menu and desktop shortcuts. The installer isn't code-signed yet, so Windows may say *Windows protected your PC*: choose **More info › Run anyway**.

What the program adds:

- **Files are links, not copies.** Drop a file on the page (or 📎 **File**) and Notesmith keeps where it is on the computer, shown under its name. Nothing is copied into Notesmith.
- **Click a file's name to open it** in its own program (Word, Excel, Bluebeam…). Change it and save it where it is: the page shows the new version within seconds. ⋯ on a file: *Show in its folder*, *Copy where it is*. If a file is moved or renamed, the page says so, with **Find it…**.
- **Email the minutes (or the agenda), with their files:** the note's ⋯ menu › *Email the minutes, with their files…*. The minutes are made into a PDF (kept in *Documents › Notesmith › Minutes*), and a new Outlook email opens with the PDF and every linked file attached as it is now, a short note with the action items, and your signature. Add who it's to and send. Without classic Outlook, a draft email file opens in your email program instead.
- **Save as a PDF…** for any note. Minutes and agendas come out **landscape**, laid out to send: your letterhead (⋯ › 🏷 Letterhead for minutes: a logo, a tagline and the company's name, kept on this computer only), the meeting's details, attendees and attendance, the numbered sections with real bullets, and the action items table (status, notes, next action and files), with the meeting and *Page 1 of 3* at the foot of each page. Every file, on the page or attached to an action item, is a card in the PDF with a **copy of the file kept inside it**: a click opens or saves it (in Acrobat or Bluebeam; they're also in the PDF's attachments list). Other notes: each file's name links to the file where it is, and the 📎 opens the copy kept in the PDF.
- **Files start folded** (just the name and where it is): ▸ shows the preview, ▾ hides it again.
- **Updates by itself:** a new version downloads in the background and Notesmith says *A new version of Notesmith is ready · Update* (closing the program installs it too).

The program keeps its own notes, apart from the browser's: sign in on both (☁), or in the browser, ⋯ › *Back up all notes*, then in the program ⋯ › *Restore from a backup*.

The program is in `desktop/` (Electron). Each version that reaches `main` is built on GitHub (`.github/workflows/windows-program.yml`) and published as a release, which installed programs pick up. To build it yourself on Windows: `cd desktop && npm install && npm run dist`.

## Put it on your computer from the browser (Windows or Mac)

1. Open the same address in **Microsoft Edge** or **Google Chrome**.
2. **Install it:** the install button at the right end of the address bar, or the list's ⋯ menu › **Install Notesmith on this computer** (in Edge: ⋯ › Apps › Install this site as an app; in Chrome: ⋯ › Cast, save and share › Install page as app). No administrator rights are needed.
3. It opens in its own window, from the Start menu, the taskbar, the Dock or Launchpad, and works offline. Typing uses the computer's keyboard, so the key bar keeps only the list and indent keys, and there's a 📎 **File** button.

The computer keeps its own notes, apart from the iPad's: sign in on both (☁) to have the same ones, or move them with backup and restore. Files only stay linked (and update by themselves) in Edge and Chrome; Safari and Firefox keep copies.

**A new icon** (or a fresh install) only shows on the Home Screen once Notesmith is added to it again, and taking the old icon off the Home Screen can delete the notes kept in it. So: ⋯ › *Back up all notes* to Files first, then remove the icon, open the address in Safari and **Add to Home Screen** again, open it, and ⋯ › *Restore from a backup*. Settings such as the notebook cover go back to their defaults.

## Setting up sync (once)

Google and Microsoft give an ID to each app people sign in to. Notesmith's comes from a registration you make: free, and only once, not on each device. You need one of the two.

### Google (Gmail)

1. Go to **console.cloud.google.com**, sign in with your Google account, and make a project called `Notesmith`.
2. Search for **Google Drive API**, and **Enable** it.
3. **Google Auth Platform** (or *OAuth consent screen*): app name `Notesmith`, your email, audience **External**.
4. **Clients** › **Create client**, type **TVs and Limited Input devices**, name `Notesmith`. It gives a **client ID** and a **client secret**.
5. **Branding**: home page `https://lugoismael711-boop.github.io/Notesmith/about.html`, privacy policy `https://lugoismael711-boop.github.io/Notesmith/privacy.html`, authorized domain `lugoismael711-boop.github.io`. Then **Audience** › **Publish app**. Until it's published, only the addresses under *Test users* can sign in, and Google wants it done again every 7 days.
6. ☁ **Sign in** in Notesmith asks for the client secret, once on each device. On a computer that's signed in, ☁ ✓ › *copy it* copies it. The ID isn't a secret, and is built in (`BUILT_IN_GOOGLE_ID` in `js/cloud.js`); without one, Notesmith asks for it too. Keep the client secret out of this repository: it's public.

### Microsoft (Outlook.com)

Microsoft gives an ID to each app that offers “Sign in with Microsoft”. Notesmith's comes from a registration you make (free, and only once, not on each device):

1. Go to **entra.microsoft.com** and sign in with your personal Microsoft account. Since June 2024 Microsoft wants each registration to be in a *directory*. If it says you have none, make one: signing up for a free Azure account (**azure.microsoft.com/free**) with the same account makes it.
2. **App registrations** › **＋ New registration**:
   - Name: `Notesmith`
   - Supported account types: **personal Microsoft accounts** (or *any directory and personal Microsoft accounts*)
   - Redirect URI: **Single-page application (SPA)**, `https://lugoismael711-boop.github.io/Notesmith/`
   - **Register**.
3. **Authentication** › add the platform **Mobile and desktop applications**, with the redirect URI `http://localhost` (for the Windows program).
4. **API permissions** › add **Microsoft Graph** › **Delegated**: `Files.ReadWrite.AppFolder`, `offline_access`, `openid`, `profile`.
5. **Overview**: copy the **Application (client) ID**. It isn't a secret. Built in (`BUILT_IN_CLIENT_ID` in `js/cloud.js`), no device asks for it; until then ☁ Sign in has a place for it.

## Updating

When you change the app, bump `VERSION` in both `js/app.js` and `sw.js`. The new version downloads in the background and the app shows **A new version of Notesmith is ready · Update**. Tap Update, or just leave the app and it switches by itself. The version is shown at the bottom of the ⋯ menu.

## Files

| File | What's in it |
|---|---|
| `index.html`, `css/app.css` | The screens |
| `css/looks.css`, `js/looks.js` | The looks: their colors and shapes, and putting one on |
| `js/papers.js`, `css/papers.css` | The lined papers and the graph paper: their colors in each look, how big an inch is on a screen, and the Meeting pad's column |
| `css/icons.woff2`, `tools/icons.py` | The line icons of the looks, and the script that makes the font |
| `js/app.js` | Notes, blocks, text keys, the caret, undo, search, export and backup |
| `js/lists.js` | Bullets, numbering and indenting |
| `js/ink.js` | The handwriting pad, palm rejection, stroke smoothing, and drawing ink as SVG |
| `js/journal.js` | The daily journal and pages: lines, tasks, Markdown, `[[links]]`, `((lines))`, linked references, links to files |
| `js/cloud.js` | Signing in with Google or Microsoft, and the notebook's files in Google Drive or OneDrive |
| `js/sync.js` | Syncing the notebook: what goes up, what comes down |
| `about.html`, `privacy.html` | What Google wants an app to have: a page about it, and its privacy policy |
| `js/merge.js` | Two devices' versions of a document put together |
| `js/photos.js` | Taking in photos, the viewer, and markup on photos |
| `js/said.js` | What was said in a recording, by whom, and what was written during it: the list under the player, and which line was written when |
| `js/hear.js` | Reading the sound of a recording, and handing it to the Windows program to type out |
| `js/facts.js` | Fact sheets: a page's facts, and every page of a kind in a table |
| `js/mail.js` | Reading an email saved as a file (Outlook's `.msg`, `.eml`): who, when, its words and its files |
| `js/graph.js` | The map of your pages: laying it out and drawing it |
| `js/decide.js` | Decisions: reading them from a line (who, when), and the log |
| `js/delay.js` | Delays: reading them from a line (the cause, the days, when), adding them up, and the log |
| `js/check.js` | Checklists: the lists to begin with, reading one that's typed, how it stands, and its page |
| `js/people.js` | The project's directory: roles and companies, reading a pasted list, and how it's shown and copied |
| `js/brief.js` | The brief before a meeting: its page, and its words to copy |
| `js/find.js` | Search: which lines have the words, and how they're shown; and every line that says a page's name |
| `js/dayview.js` | A day as one project sees it: its lines, and putting what's written back among the others |
| `js/pages.js` | 📄 Pages: all of them on one screen, and what a page shows under it |
| `js/files.js` | Files on the page: linking or copying them, keeping up with changes, and the previews (PDF, Excel, Word, CSV, text, pictures, video, sound) |
| `js/db.js` | Storage on the device (IndexedDB) and cleanup of unused photos |
| `js/ui.js` | Dialogs, menus, the Undo note |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline use and the Home Screen icon |
| `desktop/` | The Windows program: its window, files by where they are, opening them in their own program, PDFs, email through Outlook, updates; `speech.js` (the speech files, listed in `speech-files.js`), `typist.js` (typing out a recording) and `voices.js` (telling the voices in it apart), `quick.js` (a quick note from any program: its box is `quick.html`), `check.js` (run before each release) |

## How notes are stored

A note is a list of blocks: `text`, `ink`, `photo` and `file`. Text blocks sit between the other blocks.

Each note can have a `folder`: `'Projects/NHSQ'` (`/` between a folder and the one it's inside; none for the top). The folders made are kept too, empty ones included, and go in backups.

Each note also has a `type`: `scratch`, `agenda`, `meeting`, `standup`, `site`, `note`, `email` (with `mail`: `{ from, to, cc, sent, subject, id }`), or `custom:<name>` for a type you added; a `project` (optional, `''` for none); `created` / `updated` dates; and, for agendas and meeting minutes, `meeting`: `{ series, number, attendees: [{ name, company, at }], purpose, location, when, next, actions: [{ id, text, owner, created, due, status, done, seq, note, carried, from }], dropped, actionsAt }`. `owner` holds the responsible parties (“Paul, Dana Ruiz”), `created` a day, and `due` the target: a day (`YYYY-MM-DD`) or words (“TBD”); `actionsAt` is the heading the action items sit under. An action item keeps its `id` in every meeting of the series it's carried to; `at` is attendance (`present`, `absent`, `remote`) and `status` is `open`, `hold` or `closed`.

- **Journal days** are notes with `type: 'journal'`, `day: 'YYYY-MM-DD'` and `items: [{ id, text, indent }]`, a line each, the text as typed (Markdown). **Pages** are `type: 'page'` with a `title` and `items` (`star`: a favorite; `kept`: made on purpose, so it stays though it's empty). In a note, a link to a page is a piece of its formatting: `a: 'page:Boilers'`. A line's `id` is what `((id))` refers to. A link to a file is Markdown: `[RFI 104.pdf](file:///C:/Jobs/RFI%20104.pdf)` (a folder's ends in `/`).
- **Sync:** each day, page and document is a file in Notesmith's folder in Google Drive or OneDrive (`notes/day-2026-12-09.json`, `notes/page-<id>.json`, `documents/doc-<id>.json`), photos and files are in `files/`. The `sync` store keeps each file's version and what it held when last synced, for merging. Drive has no “only if it hasn't changed”, and allows two files of one name: `js/cloud.js` looks at what each version went on top of, and a second file is put into the first.
- **Ink** keeps every point as `[x, y, ms, pressure]`, plus the pad's line height, so handwriting recognition can be added later without collecting the ink again.
- **Photos** live in their own store, and notes refer to them by id. A photo that no note uses any more is deleted after 3 days, which is what lets Undo bring photos back.
- **Files** live in the same store: `{ kind: 'file', name, type, size, modified, handle, blob }`. `handle` is the browser's link to the file on the computer (Edge and Chrome); `blob` is the last version read, kept when it's 25 MB or less (for a copy, it's the file itself). In the Windows program a file is `{ kind: 'file', name, type, size, modified, path }`: where it is on the computer, and nothing else. A file block is `{ type: 'file', media, name, view }`.

## Tests

The tests use Playwright with Chromium emulating an iPad, an iPhone and a computer, and send Apple Pencil strokes and finger touches through the DevTools protocol. Files are dropped and changed in the browser's own private file system, with the test files in `tests/fixtures/`.

```sh
python3 -m http.server 8765 &
node tests/app.test.js
node tests/merge.test.js                # two devices' versions put together, thousands of random edits
node tests/devices.test.js google       # the whole notebook on a computer, a tablet and a phone, through Google Drive (tests/gmock.js)
node tests/devices.test.js ms           # the same through OneDrive (tests/msmock.js)
node tests/google.test.js               # signing in with Google's code, and what only Google Drive does
node tests/list.test.js                 # the list of documents, in detail and as cards
node tests/mine.test.js                 # the notebook's owner, and their action items on today's page
node tests/waiting.test.js              # what others owe, and the follow-up email
node tests/project.test.js              # a page for each project, lines filed under one, projects added by hand
node tests/meetings.test.js             # every meeting on one page
node tests/run.test.js                  # running a meeting, and the companies
node tests/find.test.js                 # searching
node tests/pages.test.js                # pages, links and Markdown in notes
node tests/today.test.js                # Today, pages and what they gather, by project
node tests/said.test.js                 # what was said in a recording, and what was written during it
node tests/photos.test.js               # photos and sketches on a line of a day or page
node tests/facts.test.js                # fact sheets, their tables, and the map of the pages
xvfb-run -a node tests/mail.test.js     # emails dropped on a project, read and kept with their files
node tests/send.test.js                 # a line sent to a meeting's agenda, and decisions
node tests/delay.test.js                # the delay log
node tests/brief.test.js                # the brief before a meeting
node tests/check.test.js                # checklists you reuse
node tests/people.test.js               # the project's directory
node tests/looks.test.js                # every screen in every look, on a computer, an iPad and an iPhone
node tests/papers.test.js               # the lined papers and the graph paper, measured on pictures of the screen
node tests/dayview.test.js              # a project's lines of a day, thousands of random edits (no browser)
node tests/logs.test.js                 # RFIs, submittals and changes
node tests/kinds.test.js                # a setup for each kind of meeting, and your own calendar
node tests/cards.test.js                # a meeting's action items as cards
node tests/format.test.js               # bold, italics…: Word's keys, copying and pasting
node tests/sync.test.js                 # a computer and an iPad syncing, through a stand-in for Microsoft (tests/msmock.js)
```

The Windows program has its own tests, run in the real program (Electron) with real files in a folder:

```sh
(cd desktop && npm install)
xvfb-run node tests/program.test.js     # on Windows or a Mac: node tests/program.test.js
xvfb-run node tests/quick.test.js        # a quick note from any program
xvfb-run node tests/typeout.test.js      # typing recordings out in the program (with stand-ins for the speech files)
```

Scribble can't be automated, so try it by hand on a real iPad before each release.

## Credits

- The line icons: [Lucide](https://lucide.dev) (ISC license, in `css/icons.LICENSE.txt`).
- Typing out recordings: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0) with NVIDIA's speech model [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), converted to ONNX and made smaller (int8) by the sherpa-onnx project. Notesmith downloads the model from sherpa-onnx's releases; it isn't part of this repository.
- Telling voices apart: [pyannote segmentation 3.0](https://huggingface.co/pyannote/segmentation-3.0) (MIT, © 2022 CNRS) and [WeSpeaker](https://github.com/wenet-e2e/wespeaker)'s CAM++ trained on VoxCeleb ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), both as the sherpa-onnx project has them, downloaded the same way.
