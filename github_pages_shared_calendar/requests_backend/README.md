# Archivio delle richieste

GitHub Pages ospita l'interfaccia. Il backend è un Cloudflare Worker in
TypeScript con un database D1 accessibile tramite un binding del Worker. Il
repository contiene codice e migrazioni SQL. Backup, dati reali, credenziali e
configurazioni degli account autorizzati si conservano fuori dal repository e
dagli artefatti delle build.

Lo schema in `migrations/` riguarda le richieste della pagina principale. I turni
pubblicati seguono il loro flusso su Google Calendar. Per le richieste, Apps
Script verifica l'identità Google o la sessione del dispositivo e inoltra al
Worker soltanto l'identità verificata e i dati dell'operazione. Le scritture
successive al passaggio avvengono esclusivamente su D1.

Il Worker usa il binding D1 `REQUESTS` e un segreto `BRIDGE_TOKEN`. Lo stesso
valore è configurato nelle proprietà private di Apps Script come
`REQUESTS_BRIDGE_TOKEN`. Il browser usa il deployment Apps Script esistente.
Per provare creazione, modifica, cancellazione e permessi con dati sintetici
eseguire `node worker.test.mts` da questa cartella.

## Regole dell'API

- Verificare sul server l'identità Google e l'abilitazione dell'utente a ogni
  operazione. Ricavare l'email del proprietario dal login verificato e ignorare
  quella eventualmente inviata dal client.
- Mostrare nella griglia agli utenti abilitati i soli dati necessari per le
  richieste altrui. Riservare i dettagli personali, come le note e il luogo, al
  proprietario. Verificare la proprietà sul server per modifiche e cancellazioni.
- Trattare le richieste storiche senza proprietario verificabile come consultabili
  secondo le regole della griglia e senza permesso di modifica. Conservare
  l'identità storica anche per gli utenti non più abilitati.
- Conservare la fine dell'intervallo come data esclusa. Calcolare
  `request_type_key` con `summary.trim().toUpperCase()` nel Worker e durante
  l'importazione, come nell'app attuale. I vincoli SQLite impediscono inserimenti,
  modifiche e ripristini sovrapposti per la stessa persona e tipologia.
- Registrare una cancellazione con `deleted_at` e ometterla dalla griglia. La
  durata di conservazione dei record cancellati è da definire. Il Worker
  conserva le righe cancellate e non esegue eliminazioni fisiche.

## Migrazione senza perdita di dati

1. Identificare il calendario delle richieste usato da Apps Script. Con l'account
   autorizzato a leggere anche le proprietà private, esportare il calendario
   tramite Google Calendar API con permessi di sola lettura. Leggere tutte le
   pagine tramite `nextPageToken`, senza il limite di date della griglia. Tenere
   nell'esportazione il JSON originale degli eventi, le proprietà private e i
   metadati dell'esportazione. Includere gli eventi cancellati ancora restituiti
   dall'API e distinguere le eventuali ricorrenze.
2. Conservare l'esportazione cifrata in due posizioni con accesso ristretto. Prima
   di importare, verificare che una copia si possa decifrare e leggere, registrare
   il conteggio e l'impronta SHA-256 e tenere il backup fuori dalla cartella
   pubblicata. Annotare che la completezza dello storico delle cancellazioni
   dipende dagli eventi ancora restituiti da Google.
3. Eseguire una prova in un database privato di collaudo con lo schema SQL.
   Usare `google_event_id` per riconciliare gli eventi e assegnare un ID interno
   stabile per poter ripetere l'importazione. Conservare date, proprietari,
   titolo, note, luogo e timestamp. Segnalare le sovrapposizioni preesistenti,
   gli eventi orari e le ricorrenze da valutare. Conservare ogni record nel
   backup e contabilizzare tutti i casi da riconciliare.
4. Confrontare con la sorgente il totale e gli insiemi degli ID, le date, i
   proprietari, le cancellazioni e i dettagli. Verificare che un secondo
   import produca lo stesso risultato. Verificare con due identità di test
   l'accesso, la riservatezza dei dettagli e i permessi di modifica.
5. Per il passaggio definitivo, concordare una finestra in cui sospendere le
   scritture sul calendario, acquisire e verificare un'ultima esportazione
   cifrata, quindi importare e ripetere i controlli prima di abilitare la nuova
   API. Conservare Google Calendar come archivio di recupero. Se occorre tornare
   al sistema precedente dopo aver accettato scritture sul nuovo, esportare e
   riconciliare prima le richieste create, modificate o cancellate nel frattempo.

## Controllo dell'importazione

`check-google-calendar-import.mts` richiede Node.js 22.18 o successivo. Riceve
su standard input l'archivio verificato dall'utility locale di backup e prova lo
schema in SQLite in memoria. L'utility può fornire il contenuto tramite un pipe
in memoria, così i dati decifrati restano fuori da file e output. Il controllo
stampa soltanto i conteggi aggregati.

L'ID interno della richiesta storica deriva dall'ID dell'evento Google. Le
cancellazioni complete vengono trattate come record cancellati, usando
l'ultimo aggiornamento di Google come riferimento temporale. Per ciascuna
sovrapposizione storica, la seconda migrazione permette di registrare
in `historical_overlaps` gli ID Google, il proprietario, la tipologia e le date.
Il trigger ammette una coppia sovrapposta solo se entrambi gli eventi coincidono
con le rispettive registrazioni. L'API ordinaria deve riservare gli ID Google e
la tabella delle eccezioni all'importatore. Il controllo prova due volte le
righe compatibili, ne verifica il contenuto riletto e termina con codice 2 se
alcuni eventi richiedono riconciliazione. Il codice 1 indica un errore del
controllo. Per impostazione predefinita la prova avviene soltanto in memoria.

L'opzione esplicita `--d1` richiede entrambe le migrazioni già applicate al
database di destinazione e le variabili temporanee `D1_ACCOUNT_ID`,
`D1_DATABASE_ID`, `D1_TOKEN` e `APPROVED_SNAPSHOT_SHA256`. Quest'ultima è
l'impronta SHA-256 del JSON canonico decifrato già approvato. Usare un processo
locale che passi i dati via stdin e le credenziali nell'ambiente del processo.
Le due tabelle devono essere vuote o contenere esattamente i dati previsti.
Ogni tabella viene caricata con una sola istruzione e riletta per il confronto.
Se si interrompe dopo la registrazione delle eccezioni, ripetere con la stessa
copia verificata. Qualsiasi divergenza blocca l'importazione.

- [Google Calendar API: elenco eventi e paginazione](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)
- [Cloudflare D1: migrazioni SQL](https://developers.cloudflare.com/d1/reference/migrations/)
