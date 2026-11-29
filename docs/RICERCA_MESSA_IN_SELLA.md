# La messa in sella (bike fitting): ricerca e basi dell'app BikeMotion Fit

Documento di riferimento usato per costruire il motore di analisi. Per ogni parametro è indicato
**come si misura**, **quali valori sono considerati di riferimento**, **quanto è solida l'evidenza**
e **come lo misura l'app** a partire da un video.

> Avvertenza: la messa in sella è un processo individuale. I range qui sotto sono punti di partenza
> per orientare le regolazioni. Dolori, asimmetrie anatomiche, infortuni pregressi o
> limitazioni di flessibilità richiedono un fitter qualificato e/o un professionista sanitario.

---

## 1. Che cos'è una messa in sella

La messa in sella è l'adattamento della bicicletta al ciclista attraverso i **tre punti di contatto**:

1. **Piedi**: scarpe, tacchette (posizione avanti/indietro, laterale, rotazione), plantari, spessori/cunei.
2. **Bacino**: sella (altezza, arretramento, inclinazione, modello).
3. **Mani**: manubrio (reach, drop, larghezza), attacco, leve, prolunghe aero.

Obiettivi, in ordine di priorità: **assenza di dolore e prevenzione degli infortuni → comfort sostenibile →
efficienza/potenza → aerodinamica**. Per l'agonista si cerca la posizione più aerodinamica che non
comprometta la produzione di potenza e che sia mantenibile per tutta la durata della gara.

### Ordine classico delle regolazioni

1. Anamnesi e valutazione fisica (flessibilità ischiocrurali e lombare, dismetrie, appoggio plantare).
2. **Tacchette** (fore-aft, laterale, rotazione) → influenzano la lunghezza effettiva della gamba.
3. **Altezza sella**.
4. **Arretramento sella** (setback) e inclinazione.
5. **Reach e drop** del manubrio (posizione del busto e degli arti superiori).
6. Verifica dinamica (video/motion capture) e iterazione a piccoli passi (≤ 5 mm alla volta).

L'app interviene nel punto 6, ma calcola anche indicazioni quantitative per i punti 3–5.

---

## 2. Metodo statico vs dinamico

- **Statico**: ciclista fermo, pedivella in una posizione definita, misura con goniometro
  (es. metodo Holmes con pedivella a ore 6).
- **Dinamico**: ciclista che pedala, misura con video 2D o motion capture 3D (Retül, ecc.).

I valori **non sono intercambiabili**: l'angolo di flessione del ginocchio misurato in dinamica è
**circa 5–10° (≈ 8°) maggiore** di quello statico, perché in pedalata la caviglia e il bacino
si comportano diversamente (Holliday & Swart 2021, che citano Holliday et al. 2017, Farrell et al. 2003,
Fonda et al. 2014; Ferrer-Roca et al. 2012).

**L'app lavora in dinamica**, quindi usa i range dinamici.

---

## 3. Parametri della vista laterale (piano sagittale)

### 3.1 Altezza sella → angolo del ginocchio

È il parametro con **la base scientifica più solida**.

| Metodo | Riferimento | Evidenza |
|---|---|---|
| Statico (Holmes, goniometro a ore 6) | **25–35° di flessione** | Scientifica (Holmes 1994; Peveler 2005–2011; Bini 2011) |
| Dinamico, alta intensità | **30–40° di flessione** al punto morto inferiore | Scientifica (Ferrer-Roca 2012; Swart & Holliday 2019) |
| Dinamico, bassa intensità | **33–43° di flessione** | Swart & Holliday 2019 |
| Retül (dinamico 3D) | estensione ≈ 37° ± 3°, flessione massima ≈ 110° ± 3° | Pratica |

Note:
- A intensità alta il ciclista tende a "spingere" di più col tallone e il ginocchio si estende di più:
  per questo il range è leggermente più basso.
- Sella **troppo alta** → ginocchio iperesteso (< 30°), punta del piede che scende ("ankling" eccessivo),
  bacino che oscilla (hip rocking), dolore posteriore al ginocchio / tendine d'Achille.
- Sella **troppo bassa** → ginocchio troppo flesso (> 40°), elevato stress femoro-rotuleo, dolore anteriore
  al ginocchio, perdita di potenza.
- Le formule antropometriche sono solo un punto di partenza:
  - **LeMond**: 0,883 × cavallo = centro movimento centrale → sella.
  - **Hamley / 109%**: 1,09 × cavallo = pedale → sella (in diversi studi lascia il ginocchio fuori da 25–35°
    più della metà delle volte, Peveler).
  - **Holliday & Swart 2021**: altezza sella + pedivella ≈ **95–99% della lunghezza trocanterica** della gamba
    (media 97,1 ± 2,2% su 50 ciclisti allenati).
  - Nel confronto di Peveler il **metodo Holmes** (angolo del ginocchio) è il più affidabile.

**Come lo misura l'app**: angolo anca–ginocchio–caviglia per ogni fotogramma; per ogni ciclo di pedalata prende
la **flessione minima (massima estensione)** e la flessione con la pedivella a ore 6. Con un modello a due segmenti
(coscia + gamba) calcola **di quanti mm spostare la sella lungo il tubo piantone** per portare l'angolo al centro del
range (vedi §6).

### 3.2 Flessione massima del ginocchio (punto morto superiore)

Riferimento indicativo ≈ **105–115°** (Retül ≈ 110 ± 3°). Valori molto alti (> 120°) suggeriscono sella bassa o
pedivelle lunghe rispetto all'antropometria, con aumento del carico femoro-rotuleo.

### 3.3 Angolo dell'anca (busto–coscia)

- Misurato come spalla–anca–ginocchio. Il valore critico è **l'angolo minimo (anca chiusa)**, al punto morto superiore.
- Indicazioni pratiche: 55–65° su strada (Burt 2014, angolo statico al PMS). Holliday & Swart hanno misurato una media di
  77 ± 5° (definizione articolare "vera", non direttamente confrontabile).
- In posizione crono/aero l'anca si chiude molto: un angolo troppo chiuso riduce potenza e comfort respiratorio
  (la potenza cala quando l'angolo corpo-coscia viene ridotto rispetto a quello scelto liberamente).
- Leve: pedivelle più corte, rialzare manubrio/appoggi, avanzare la sella (con il vincolo UCI), ruotare il bacino.

### 3.4 Angolo del busto (torso)

Angolo della linea anca→spalla rispetto all'orizzontale, mani in presa principale.

| Disciplina | Range indicativo | Fonte |
|---|---|---|
| Cicloturista | 50–60° | Pruitt & Matheny 2006 |
| Fitness / endurance | 40–55° | Pruitt & Matheny 2006; Burt 2014 |
| Agonista strada (sulle leve) | 30–45° | Pruitt & Matheny 2006; Burt 2014 |
| Crono / triathlon | ≈ 8–25° | studi aerodinamici: il busto completamente orizzontale non è il più veloce; ≈ 8° minimizza la resistenza ad alta velocità |

Evidenza: pratica. Il busto va scelto in funzione della flessibilità (ischiocrurali, lombare) e della durata della gara.

### 3.5 Angolo della spalla

Angolo anca–spalla–gomito (busto vs braccio). Non esiste un range validato scientificamente
("None to date", Holliday & Swart 2021). In pratica: **≈ 80–90° su strada** (BikeFit usa 90°, molti fitter 80°),
≈ **85–100° in crono** con il braccio quasi verticale sotto la spalla. Holliday & Swart hanno misurato 112 ± 7° con
una definizione diversa. Valori molto aperti indicano reach eccessivo; molto chiusi un abitacolo corto.

### 3.6 Angolo del gomito

- Strada, mani sulle leve: **20–30° di flessione** (Burt 2014); misurato in ciclisti allenati 19 ± 8° (Holliday & Swart).
  Braccia completamente tese = assenza di ammortizzazione e tensione su spalle/collo.
- Crono: avambraccio sulle protesi, flessione ≈ 70–100° (gomito ≈ 90° con braccio verticale).

### 3.7 Arretramento sella e KOPS

- **KOPS** (Knee Over Pedal Spindle): filo a piombo dalla parte anteriore del ginocchio che passa per il perno del pedale con
  pedivella a ore 3. È un criterio di **esperienza**, non validato: K. Bontrager ("KOPS and other myths") mostra che non ha
  base fisiologica, perché la gravità non determina la capacità di spingere sul pedale.
- L'arretramento va scelto insieme ad altezza, reach e busto: serve a bilanciare il peso tra sella e mani e a gestire l'angolo
  dell'anca. Nei crono la sella avanzata (KOPS "positivo") è frequente.
- Riferimento statistico (Holliday & Swart 2021): arretramento ≈ 10,3 ± 2,3% dell'altezza sella.
- **Regola UCI (crono su strada)**: la punta della sella deve stare ad almeno 5 cm dietro la verticale del movimento centrale
  (deroga morfologica fino a 0 cm); le dimensioni delle protesi dipendono dalla statura. Verificare sempre il regolamento in vigore.

**Come lo misura l'app**: distanza orizzontale tra il centro articolare del ginocchio e il perno del pedale stimato, con
pedivella a ore 3. Il centro articolare sta qualche cm dietro la tuberosità tibiale usata nel KOPS classico, quindi è riportato
come valore informativo, non come giudizio.

### 3.8 Caviglia e piede

- Range di plantiflessione statica al PMI: 5–15° (Burt 2014); in dinamica i ciclisti allenati sono più plantiflessi.
- Lo stile di caviglia è individuale: non esiste un angolo obbligatorio. Diventa un segnale quando la **punta scende molto
  in fondo alla pedalata insieme a un ginocchio iperesteso**: è la tipica compensazione di una sella troppo alta.
- Tacchetta: in genere con la testa del 1° metatarso sul (o leggermente davanti al) perno del pedale; tacchetta più arretrata
  riduce il lavoro del polpaccio (usata in triathlon/crono). Rotazione secondo la posizione naturale del piede; il gioco
  (float) tipico è 4,5–9°.

### 3.9 Oscillazione del bacino

Spostamenti verticali/laterali eccessivi del bacino indicano sella alta, dismetria o scarso controllo del core. L'app misura
l'escursione verticale del punto dell'anca per ciclo (vista laterale) e l'inclinazione della linea delle anche (vista frontale).

---

## 4. Parametri della vista frontale

- **Tracking del ginocchio**: il percorso del ginocchio visto da davanti dovrebbe essere stretto e il più possibile verticale,
  allineato a anca e piede. Movimenti mediali (valgismo dinamico) o laterali eccessivi sono legati a sovraccarichi
  (sindrome femoro-rotulea, bandelletta ileotibiale).
- **Leve**: posizione laterale delle tacchette (stance width / Q-factor), spessori (pedal spacer), cunei varo/valgo, plantari,
  rotazione della tacchetta, altezza sella.
- **Inclinazione del bacino**: oscillazione della linea anca destra–anca sinistra. Valori alti → sella alta, dismetria, scarsa stabilità.
- **Asimmetria destra/sinistra**: differenze marcate tra le due ginocchia suggeriscono dismetrie o problemi di appoggio.

L'app calcola per ogni gamba: deviazione del ginocchio dalla linea anca–caviglia (in mm o in % della larghezza del bacino),
escursione laterale per ciclo, traiettoria del ginocchio e asimmetria.

---

## 5. Riferimenti antropometrici (Holliday & Swart 2021, n = 50 ciclisti su strada allenati)

| Variabile | Media ± DS |
|---|---|
| Altezza sella + pedivella / lunghezza trocanterica | 97,1 ± 2,2 % |
| Arretramento / altezza sella | 10,3 ± 2,3 % |
| Dislivello sella–manubrio / altezza sella | 13,0 ± 3,6 % |
| Reach / statura | 35,9 ± 1,2 % |
| Ginocchio al PMI (statico) | 36 ± 7° |
| Gomito | 19 ± 8° |

---

## 6. Come l'app calcola la correzione dell'altezza sella

1. Per ogni ciclo prende il fotogramma di massima estensione: anca **H**, ginocchio **K**, caviglia **A** (in mm).
2. Lunghezze coscia `T = |HK|` e gamba `S = |KA|` (mediana sui cicli).
3. Angolo interno obiettivo `θ = 180° − flessione obiettivo` → distanza anca–caviglia obiettivo
   `d = √(T² + S² − 2·T·S·cos θ)` (teorema del coseno).
4. Sposta l'anca lungo la direzione del tubo piantone (angolo sella impostabile, es. 73° strada, 76–78° crono)
   e risolve `|A − (H + Δ·u)| = d` per Δ.
5. Δ > 0 = alzare la sella, Δ < 0 = abbassarla. Si consiglia di procedere a passi ≤ 5 mm e di ripetere il video, perché
   la caviglia compensa parzialmente.

---

## 7. Analisi video 2D: affidabilità e protocollo

### Accuratezza della stima della posa

- MediaPipe in vista sagittale ha errori tipici di **3–9°** rispetto ai marker (anca, ginocchio, caviglia) e risulta
  **debole su piede e caviglia**, soprattutto con frame rate e risoluzione bassi (Sport Sciences for Health, 2024).
- Altre reti pre-addestrate: 3–12° (HRNet), 4–22° (OpenPose).
- Il confronto manuale vs automatico in bike fit mostra differenze di 3–12° a ore 3.
- Conseguenza: l'app usa **medie su molti cicli** (riducono l'errore casuale), filtraggio che non schiaccia i picchi
  (Savitzky-Golay), controlli di qualità e indica il livello di evidenza di ogni parametro. Il ginocchio è il dato più
  affidabile; la caviglia va letta con cautela.

### Con o senza adesivi: quanto cambia l'affidabilità

| Misura | Con adesivi sui reperi ossei | Senza adesivi (solo stima AI) |
|---|---|---|
| Angolo del ginocchio | ±2–3° | ±5–9° |
| Altezza sella (derivata) | ±5–8 mm | ±12–20 mm |
| Anca e busto | ±3–4° | ±5–9° (centro articolare ≠ trocantere) |
| Caviglia e piede | ±5° | poco affidabile (10–20°) |
| Ginocchio–perno pedale (KOPS) | ±10 mm | ±25 mm |

Da dove vengono i numeri:
- **Video 2D con marker vs sistema 3D**: in pedalata il 2D sottostima l'estensione del ginocchio di circa
  2–2,5°, in linea con i 2–3° di studi precedenti; correlazioni 0,96 (anca), 0,96 (ginocchio), 0,92 (caviglia).
- **Stima della posa senza marker vs marker**: MediaPipe 3–9° (piede e caviglia scarsi), TransPose 1–10°,
  OpenPose 4–8° su anca e ginocchio e 15–22° sulla caviglia.
- **Sensibilità della sella** (modello a due segmenti, coscia 400–480 mm): vicino al range ottimale
  1° di ginocchio ≈ **2–2,6 mm** di sella. Quindi ±3° ≈ ±7 mm e ±7° ≈ ±16 mm.

Conseguenze pratiche:
- Il range dinamico ottimale è largo 10° (≈ 2,5 cm di sella). Senza adesivi l'incertezza ne copre gran parte:
  l'analisi riconosce con sicurezza solo gli errori grandi (sella sbagliata di oltre ~1,5–2 cm).
- Gran parte dell'errore senza adesivi è **sistematico** (stessa persona, stessa ripresa), quindi le
  **differenze prima/dopo** una modifica, a parità di condizioni, sono più affidabili del valore assoluto.
  La media su 20–30 cicli riduce l'errore casuale, non quello sistematico.
- Una differenza tra gamba destra e sinistra è considerata reale solo se supera l'incertezza combinata
  dei due lati (≈ 10° senza adesivi, 6° con adesivi).

Come lo usa l'app: ogni parametro riporta la propria incertezza; un valore fuori range ma entro il margine
è indicato come **incerto** e la relativa modifica come "da verificare". Se l'utente sceglie gli adesivi ma
l'app li trova in meno del 60% dei fotogrammi, il report usa automaticamente margini intermedi (25–60%)
o quelli senza adesivi (< 25%).

### Controlli automatici sulla qualità della ripresa

Prove numeriche sul ciclista sintetico (geometria nota) mostrano che l'errore casuale dei punti pesa poco,
perché la media su molti cicli lo annulla, mentre gli errori **sistematici** pesano molto:

| Errore simulato | Ginocchio | Sella |
|---|---|---|
| Tremolio casuale fino a 14 mm per punto | < 1° | < 3 mm |
| Punto del ginocchio spostato di 2 cm in avanti | +4,9° | +16 mm |
| Punto dell'anca spostato di 2 cm in avanti | −2,4° | −7 mm |
| Telecamera di sbieco di 20° | −2,5° | −6,6 mm |
| Pedivella dichiarata 170 invece di 172,5 mm | — | 0,4 mm |

Per questo l'app:

- **Sbieco**: con l'adesivo sulla **faccia esterna della pedivella, 3–5 cm dal pedale verso il centro** (un punto
  rigido sul cerchio; sopra il perno non va bene perché, vista di lato, l'estremità della pedivella è coperta
  dal pedale e dalla scarpa) adatta un'ellisse al percorso dell'adesivo. Il rapporto tra gli assi è il coseno dell'angolo di sbieco: fino a 30°
  i punti vengono riportati nel piano della bici (errore residuo < 0,1° sul sintetico), oltre 10° la ripresa
  è segnalata da rifare e i margini di errore si allargano di un livello. Senza adesivi la traiettoria del
  piede non è rigida (la caviglia ruota) e lo sbieco viene solo segnalato oltre 20°. Il vecchio controllo sul
  residuo del cerchio non scattava mai (0,022 a 20° contro una soglia di 0,12).
- **Perno del pedale dall'adesivo della pedivella**: il perno sta sulla stessa retta dal movimento centrale,
  più lontano di L / (L − d), con L = lunghezza della pedivella e d = distanza adesivo–perno. Se d non è
  misurata con il righello la si stima proiettando i punti del piede sulla direzione della pedivella e
  facendone la media su giri interi: gli scostamenti costanti (suola, errori della posa) si annullano. Sul
  ciclista sintetico l'errore è < 3 mm anche con i punti del piede spostati di 2 cm. La proiezione vale
  R + a·cos φ + b·sin φ: il fit ai minimi quadrati ricava R anche quando manca una parte del giro.
- **Adesivo della pedivella coperto dalla scarpa**: intorno a ore 6 la pedivella punta verso l'alto, dentro la
  sagoma della scarpa, e l'adesivo può sparire per un tratto. Riempire i buchi in linea retta faceva sembrare
  il cerchio schiacciato, cioè uno sbieco di 14–21° che non c'era (ginocchio −1/−3°, sella −3/−8 mm). Ora
  cerchio e sbieco si calcolano solo sui punti visti (bastano 7 settori di 30° su 12) e i fotogrammi mancanti
  si ricostruiscono interpolando l'angolo lungo il cerchio. Le macchie molto più piccole del solito (adesivo
  visto a metà mentre entra o esce da dietro la scarpa) vengono scartate. Sul sintetico, con l'adesivo coperto
  fino a ±70° attorno a ore 6, sella e ginocchio restano invariati.
- **Picco del ginocchio**: la massima estensione è il vertice di una parabola ai minimi quadrati sui
  fotogrammi a ±35° di pedivella dal minimo. Il minimo grezzo di una serie rumorosa è sempre troppo basso
  (con 14 mm di tremolio −1,4°, cioè sella da abbassare per errore); con la parabola l'errore scende a −0,5/−0,8°.
  Con questo affinamento 30 fps bastano: a 60 fps l'errore non migliora e il tempo di analisi raddoppia.
- **Mosso**: a 90 rpm il pedale viaggia a circa 1,6 m/s, quindi con esposizione 1/60 s si sposta di circa 27 mm
  per fotogramma. Il browser non permette di impostare l'esposizione. Con gli adesivi il mosso si misura
  dall'allungamento della macchia di colore (√(12·(σ²max − σ²min))); oltre 30 mm i margini si allargano.
  Dal vivo l'app chiede più luce se l'adesivo della pedivella risulta strisciato o se l'immagine è scura.
- **Adesivi seguiti nel tempo**: ogni adesivo viene cercato prima dove lo prevede il moto dei due fotogrammi
  precedenti; un salto incoerente (altro oggetto dello stesso colore) viene scartato. Caviglia e pedivella,
  vicine tra loro, vengono riordinate se invertite (il perno del pedale è sempre più lontano dal ginocchio).
- **Coerenza destra/sinistra**: coscia e gamba in mm (scala dalla pedivella in ciascuna ripresa) devono
  coincidere tra i due lati entro il 3% con adesivi e il 6% senza; altrimenti l'asimmetria non viene considerata.
- **Vista frontale in mm**: la scala viene dalla tibia misurata nelle riprese laterali. Nel giro la tibia passa
  per la verticale, quindi la sua lunghezza apparente massima (90° percentile) è quella reale; sta alla
  profondità delle ginocchia, per cui non c'è errore di prospettiva (che invece avrebbe una scala presa dal
  manubrio, circa 40–50 cm più vicino alla telecamera).
- **Confronto prima/dopo**: una variazione conta come reale solo se supera l'incertezza combinata delle due
  misure, √(e₁² + e₂²).

### Protocollo di ripresa

- Bici su rullo, **ruote in bolla**; telecamera **perpendicolare** al piano della bici, a livello, all'altezza della sella circa,
  a **2–3+ m** (tutto il corpo nell'inquadratura per tutta la pedalata).
- **60 fps e 1080p** se possibile, luce abbondante, sfondo uniforme e contrastato, abbigliamento aderente.
- Riscaldamento di 5–10 min, cadenza abituale (75–95 rpm), intensità rappresentativa (endurance o soglia/gara), 20–30 s di ripresa.
- Riprendere **entrambi i lati** e anche da **davanti** (o da dietro), centrati sulla bici, all'altezza del ginocchio.
- Segnare a terra la posizione di bici e telecamera per ripetere identicamente la ripresa dopo ogni modifica.

---

## Fonti

- Holliday W., Swart J. (2021). *Anthropometrics, flexibility and training history as determinants for bicycle configuration.*
  Sports Medicine and Health Science 3(2):93–100. https://pmc.ncbi.nlm.nih.gov/articles/PMC9219349/
- Swart J., Holliday W. (2019). *Cycling Biomechanics Optimization – the (R)Evolution of Bicycle Fitting.*
  Current Sports Medicine Reports. https://pubmed.ncbi.nlm.nih.gov/31834181/
- Ferrer-Roca V. et al. (2012). Confronto tra metodo statico e dinamico per l'altezza sella (range dinamico 30–40°);
  citato in Journal of Science and Cycling e in https://www.cyclingweekly.com/fitness/bike-fit/set-saddle-height-how-to-25379
- Peveler W. et al. — confronto dei metodi per l'altezza sella (Holmes, 109%, LeMond). https://www.sponet.de/sponet/Record/4010655
- Effect of bike-fit in the perception of comfort, fatigue and pain. https://pubmed.ncbi.nlm.nih.gov/27490817/
- Bontrager K. *KOPS and other myths.* https://www.sheldonbrown.com/kops.html
- Retül: range di riferimento citati in https://www.bikeradar.com/reviews/maintenance/tools-kits-and-boxes/fitting-systems/retul-fit-system-review
  e https://tririg.com/blogs/latest/review-retul-university
- BikeFit, angoli spalla e anca in crono/triathlon. https://bikefit.com/blogs/bikefit-blog/how-to-fit-a-triathlon-or-tt-bike-part-3-upper-body-positioning
- Posizione crono e aerodinamica. https://www.cyclingnews.com/features/tt-bike-fit-what-makes-a-good-position ;
  https://www.sportsperformancebulletin.com/endurance-injuries-and-health/cyclists-know-your-place/
- Validità di MediaPipe/TransPose in ciclismo (Sport Sciences for Health, 2024). https://link.springer.com/article/10.1007/s11332-023-01075-7
- Validità delle reti neurali per la cinematica degli arti inferiori in ciclismo. https://www.springermedizin.de/validity-of-neural-networks-in-determining-lower-limb-kinematics/25476968
- Video 2D con marker vs 3D in pedalata (estensione ginocchio −2,2°; r = 0,92–0,96). https://core.ac.uk/download/235627529.pdf
- García-López J., Abal del Blanco P. Kinematic analysis of bicycle pedalling using 2D and 3D motion capture. https://commons.nmu.edu/isbs/vol35/iss1/125
- Reti neurali (OpenPose, MSRA) vs marker in pedalata. https://informahealthcare.com/doi/full/10.1080/02640414.2023.2194725
- Protocollo di ripresa: https://www.myvelofit.com/fit-academy/myvelofit-setup-instructions/ ; https://apopt.com/cycling/cycling.php
- Tacchette: https://www.bikeradar.com/features/how-to-set-up-clipless-pedal-cleats/
- Regolamento UCI (posizione crono). https://www.uci.org/pressrelease/uci-regulations-for-road-cycling-changes-for-time-trials/1QmN4gRxrsgeQtgahAAfXr
