# Archivio delle richieste

GitHub Pages ospita l'interfaccia. Il backend previsto è un Cloudflare Worker in
TypeScript con un database D1 accessibile tramite un binding del Worker. Il
repository contiene codice e migrazioni SQL. Backup, dati reali, credenziali e
configurazioni degli account autorizzati si conservano fuori dal repository e
dagli artefatti delle build.

Lo schema in `migrations/` riguarda le richieste della pagina principale. I turni
pubblicati seguono il loro flusso attuale. La migrazione SQL crea soltanto lo
schema. Il Worker, l'esportatore e l'importatore sono da implementare prima del
passaggio in produzione.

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
  conservazione dei record cancellati va definita insieme alla conservazione
  dei backup prima del passaggio in produzione.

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

- [Google Calendar API: elenco eventi e paginazione](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)
- [Cloudflare D1: migrazioni SQL](https://developers.cloudflare.com/d1/reference/migrations/)
