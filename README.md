# BikeMotion Fit

**Online:** app per telefono → https://andrea-b20.github.io/bikemotion-fit/mobile/ · versione desktop → https://andrea-b20.github.io/bikemotion-fit/

App web per la **messa in sella da video**: stima la posa del ciclista fotogramma per fotogramma
(MediaPipe Pose, eseguito nel browser: il video non lascia il computer), ricostruisce il movimento
centrale e la pedivella, segmenta i cicli di pedalata e calcola angoli, distanze e raccomandazioni.

## Avvio

Per lavorarci in locale serve un server statico (dalla cartella del progetto) (i moduli ES e il modello di posa non funzionano da `file://`):

```bash
python3 -m http.server 5173
```

Poi apri http://localhost:5173 in Chrome, Edge o Safari. Al primo avvio vengono scaricati da CDN la
libreria MediaPipe Tasks Vision e il modello di posa (serve la connessione).

## App per telefono (`mobile/`)

Versione per smartphone (web app installabile, iPhone e Android) con **riprese guidate in tempo reale**:

1. **Preparazione**: checklist su abbigliamento aderente, posizione degli **adesivi sui punti anatomici**
   (con schema), bici in bolla, luce, telefono e riscaldamento.
2. **Tre riprese guidate**: lato destro, lato sinistro, frontale. Durante la ripresa l'app controlla
   dal vivo e ti dice (anche a voce) cosa sistemare: ciclista intero nell'inquadratura, distanza,
   lato giusto, telefono perpendicolare alla bici, altezza, livella (sensori del telefono), luce,
   cadenza. Quando è tutto a posto parte da sola con un conto alla rovescia.
3. **Analisi sul telefono** con il modello ad alta precisione e, se usi gli adesivi colorati, aggancio
   dei punti agli adesivi.
4. **Report combinato**: altezza sella valida per entrambe le gambe, asimmetrie destra/sinistra,
   tracking delle ginocchia, priorità delle modifiche, fotogrammi chiave; salvataggio sul telefono
   (con immagini e grafici), **report PDF** e **confronto prima/dopo** tra due sessioni.

Controlli automatici sulla ripresa: correzione dello **sbieco** dal percorso dell'adesivo sulla pedivella,
**mosso** misurato dalla forma degli adesivi, adesivi **seguiti nel tempo**, **coerenza** tra lato destro e
sinistro, vista frontale in **mm** con la scala presa dalla tibia (dettagli in `docs/`, sezione 7).

**Affidabilità:** studio in simulazione su ciclisti virtuali in [`docs/STUDIO_AFFIDABILITA.md`](docs/STUDIO_AFFIDABILITA.md)
(`node tools/reliability-study.mjs`).

Include anche una **livella** per mettere la bici in bolla e misurare l'inclinazione della sella, e un
**video tutorial** (2 minuti e mezzo) su come posizionare gli adesivi, con voce narrante opzionale.

### Rigenerare il video tutorial

Il video è disegnato via codice (`js/tutorial.js`: copione, scene e animazioni) e codificato in MP4 nel
browser da `tools/render-tutorial.html` (WebCodecs + mp4-muxer). Dopo aver modificato il copione apri la
pagina con un server locale, premi "Genera MP4" e salva il file in `mobile/tutorial/adesivi.mp4`.

**Con o senza adesivi.** Si può scegliere di non usare gli adesivi: l'analisi resta disponibile ma è meno
precisa (ginocchio ±5–9° invece di ±2–3°, altezza sella ±12–20 mm invece di ±5–8 mm; caviglia e piede poco
affidabili). Ogni parametro del report riporta la propria incertezza e i valori fuori range ma entro il
margine di errore vengono segnalati come "da verificare" invece che come modifiche da fare. Dettagli e fonti
in `docs/RICERCA_MESSA_IN_SELLA.md`.

### Provarla sul telefono

La fotocamera nel browser richiede HTTPS. Dal computer (telefono sulla stessa rete Wi-Fi):

```bash
python3 tools/serve_https.py
```

Apri sul telefono l'indirizzo `https://<ip-del-computer>:8443/mobile/` che compare nel terminale,
accetta l'avviso sul certificato (è generato in locale) e, su iPhone, consenti fotocamera e sensori
di movimento. Da Condividi → "Aggiungi alla schermata Home" si usa come un'app a schermo intero.

## Cosa misura

**Vista laterale**
- Flessione del ginocchio in massima estensione e a ore 6 (altezza sella, range dinamico 30–40° / 33–43°)
- Flessione massima del ginocchio (punto morto superiore)
- Angolo dell'anca chiuso, angolo del busto, angolo della spalla, flessione del gomito
- Escursione della caviglia e inclinazione del piede a ore 6
- Posizione del ginocchio rispetto al perno del pedale a ore 3 (KOPS, informativo)
- Oscillazione verticale del bacino, cadenza
- **Correzione dell'altezza sella in mm** (modello a due segmenti lungo il tubo piantone)
- Misure in mm con scala automatica dal cerchio del pedale e dalla lunghezza della pedivella

**Vista frontale / posteriore**
- Allineamento del ginocchio rispetto alla linea anca–caviglia (valgo/varo) in fase di spinta
- Escursione laterale del ginocchio per ciclo, traiettoria, asimmetria destra/sinistra
- Oscillazione e inclinazione media del bacino, rollio delle spalle

Ogni parametro riporta media ± deviazione standard sui cicli, il range di riferimento per la disciplina
(strada endurance, strada agonismo, crono/triathlon, gravel, MTB XC) e il livello di evidenza.

Altre funzioni: webcam con anteprima live e registrazione di una clip, revisione fotogramma per fotogramma
con overlay, fotogrammi chiave, calibrazione manuale, confronto prima/dopo tra sessioni salvate,
esportazione JSON/CSV, report stampabile, calcolatore delle misure di partenza (LeMond, 109%, Holliday & Swart).

## Struttura

| File | Contenuto |
|---|---|
| `index.html`, `css/style.css` | Interfaccia |
| `js/main.js` | Flusso dell'app: video, webcam, elaborazione, revisione, report |
| `js/pose.js` | Wrapper MediaPipe Pose Landmarker |
| `js/geometry.js` | Angoli, fit del cerchio, filtro Savitzky-Golay, statistiche |
| `js/analysis.js` | Analisi laterale e frontale (cicli, metriche, correzione sella, qualità) |
| `js/recommendations.js` | Profili, range di riferimento, raccomandazioni, calcolatore |
| `js/draw.js` | Overlay sul video e grafici |
| `docs/RICERCA_MESSA_IN_SELLA.md` | Ricerca sulla messa in sella con le fonti |
| `js/guide.js` | Guida live alla ripresa (inquadratura, lato, perpendicolarità, livella, luce, cadenza) |
| `js/markers.js` | Rilevamento degli adesivi colorati vicino ai punti stimati |
| `js/report.js` | Report combinato delle tre riprese |
| `js/reliability.js` | Incertezza delle misure con e senza adesivi |
| `js/tutorial.js` | Copione e animazione del video tutorial sugli adesivi |
| `mobile/tutorial/` | Video tutorial (MP4) e copertina |
| `tools/render-tutorial.html` | Anteprima e generazione del video tutorial |
| `js/videoproc.js` | Elaborazione dei video registrati |
| `mobile/sessions.js` | Sessioni salvate (IndexedDB), confronto prima/dopo, report PDF |
| `mobile/` | App per telefono (PWA): interfaccia, manifest, service worker, icone |
| `tools/reliability-study.mjs` | Studio di affidabilità in simulazione (ciclisti virtuali) |
| `tools/serve_https.py` | Server HTTPS locale per provare l'app sul telefono |
| `tests/` | Test numerici con un ciclista sintetico di geometria nota |

## Test

```bash
node tests/synthetic.test.mjs && node tests/mobile.test.mjs && node tests/phase1.test.mjs
```

## Limiti

L'analisi è 2D: la ripresa deve essere perpendicolare alla bici e in bolla (con l'adesivo sulla pedivella lo
sbieco fino a 30° viene corretto). L'app non è ancora stata validata su ciclisti reali: i margini di errore
vengono dalla letteratura. La stima della posa ha errori
tipici di 3–9° (meno precisa su piede e caviglia); le medie su 20–30 cicli riducono l'errore casuale.
Le indicazioni sono punti di partenza da verificare a piccoli passi, non sostituiscono un bike fitter
o un professionista sanitario in caso di dolore.
