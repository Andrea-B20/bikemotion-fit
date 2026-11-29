# Quanto sono affidabili i dati e se i consigli funzionano

Studio in simulazione: le tabelle complete sono in
[`STUDIO_AFFIDABILITA_risultati.md`](STUDIO_AFFIDABILITA_risultati.md). Per rigenerarle:

```bash
node tools/reliability-study.mjs
```

## Cosa è stato fatto

Mancano riprese di ciclisti veri misurati anche con un sistema di riferimento, quindi non si può ancora dire
quanto l'app sbagli nella realtà. Si può però verificare, con ciclisti virtuali di cui si conosce tutto, se
**la catena di calcolo e le regole di decisione** funzionano quando i punti del corpo hanno errori realistici.

**Ciclisti virtuali.** Per ognuno vengono estratti a caso:

- statura (160–195 cm) e lunghezze di coscia e gamba con le proporzioni antropometriche (± 3% individuale);
- piede, tacchetta e spessore della suola;
- stile di caviglia: inclinazione media del piede ed escursione nel giro;
- busto e braccia.

Il piede si inclina di più quando la sella sale (compensazione con la caviglia, 0,1°/mm), come fanno i
ciclisti veri. Le prove sono ripetute anche senza compensazione. Il modello è tarato perché la formula di
LeMond (0,883 × cavallo) dia in media circa 33° di flessione, con forte variabilità tra persone, come nei
dati pubblicati.

**Riprese simulate.** Si riprendono lato destro e sinistro a 30 fps per 12 s, a 80–95 rpm, con la telecamera
di sbieco fino a 12°: è quanto lascia passare la guida dal vivo.

**Errori dei punti.**

- *Senza adesivi (MediaPipe)*:
  - uno scostamento sistematico per ogni punto (anca ±20 mm, ginocchio ±14, caviglia ±12, piede ±18), metà
    legato alla persona e uguale in tutte le sessioni e metà diverso a ogni ripresa;
  - una parte che cambia lungo il giro;
  - tremolio.

  I valori sono scelti perché l'errore sul ginocchio cada nell'intervallo pubblicato per MediaPipe in
  ciclismo (3–9°). Il risultato dipende quindi da questa scelta.
- *Con adesivi*:
  - errore di posizionamento del dito a ogni sessione (trocantere ±10 mm, ginocchio ±6, malleolo ±4);
  - la pelle che scorre sul trocantere durante la pedalata;
  - adesivo sulla faccia esterna della pedivella, 3–5 cm dal pedale (distanza stimata dall'app, non misurata).

**Cosa si misura.**

1. Errore e ripetibilità delle misure.
2. Se la decisione sulla sella (alza / abbassa / da verificare / ok) è giusta.
3. Se, seguendo l'app sessione dopo sessione, la sella arriva davvero nel range 30–40°.
4. Il confronto con le formule statiche.
5. Il peso dello sbieco.
6. I falsi allarmi di asimmetria.

## Risultati principali (300 ciclisti virtuali per prova)

Adesivo della pedivella a 30–50 mm dal perno, con la distanza stimata dall'app (non inserita).

**Precisione delle misure** (media dei due lati):

| | Con adesivi | Senza adesivi |
|---|---|---|
| Ginocchio: 95% degli errori entro | ±3,0° | ±8,1° |
| Modifica della sella: errore (DS) | ±4 mm | ±10 mm |
| Variazione minima rilevabile tra due sessioni | 4,2° | 6,7° |

I valori sono in linea con quelli dichiarati nell'app (±2–3° e ±5–8 mm con adesivi, ±5–9° e ±12–20 mm senza).

**Decisioni sulla sella** (con adesivi / senza):

- sella chiaramente alta o bassa (oltre 3° fuori range): "da fare" nella direzione giusta nell'89–99% /
  67–70% dei casi;
- direzione sbagliata: **0%** in entrambe le modalità;
- sella già giusta con una modifica "da fare" proposta: 4% / 5%. Negli altri casi l'app dice "ok" o propone
  solo di centrare.

**Seguendo l'app la sella arriva nel range?** Ciclisti con la sella regolata con la formula del cavallo più
qualche ritocco a sensazione:

| | Nel range alla partenza | Nel range alla fine | Entro 33–37° | Sessioni |
|---|---|---|---|---|
| Con adesivi | 41% | **100%** | 78% | 3,0 |
| Senza adesivi | 44% | **85%** | 46% | 3,7 |
| Solo formula LeMond / Hamley | 39–44% | – | – | – |

Con la regola di correzione precedente gli stessi ciclisti arrivavano nel range nel 51–53% dei casi con adesivi
e nel 20–28% senza (partendo da 15–45 mm di errore).

## Cosa ha trovato lo studio e cosa è stato corretto

1. **La vecchia regola sulla sella si fermava sul bordo del range.**
   - Chi partiva con la sella sbagliata veniva corretto finché la misura entrava nella fascia "da verificare",
     poi l'app si fermava.
   - Con gli adesivi solo metà dei ciclisti arrivava nel range, anche se la misura era precisa.
   - **Correzione:** l'app propone sempre la modifica verso il **centro** del range (35°), a passi di
     massimo 10 mm.
   - Con gli adesivi (errore ≤ ±5°) la propone anche nella zona incerta: dopo la modifica il valore vero
     resta dentro 30–40°.
   - Senza adesivi propone il **60%** della stima. È il compromesso migliore tra il portare nel range chi è
     fuori e il rischio di spingere fuori chi è già dentro.
2. **Il controllo di coerenza destra/sinistra dava falsi allarmi nel 40% dei casi** e non riconosceva
   nemmeno una ripresa di sbieco di 20°.
   - **Correzione:** ora confronta la lunghezza totale della gamba, che è più stabile, con soglie tarate sul
     95° percentile (4,5% con adesivi, 8% senza). Falsi allarmi nello studio: 8% con adesivi (la distanza
     dell'adesivo della pedivella stimata aggiunge un po' di variabilità alla scala), 3% senza.
   - Resta un controllo per errori grossolani, non per lo sbieco.
3. **La correzione dello sbieco serve poco sul ginocchio.**
   - Entro 12–20° di sbieco l'effetto sugli angoli è piccolo rispetto agli altri errori.
   - L'adesivo sulla pedivella resta utile per la scala in mm e per il centro della pedalata.

## Cosa la simulazione non può dire

- **L'errore vero di MediaPipe su ciclisti veri.** È stato *ipotizzato* dalla letteratura. Se in realtà fosse
  più grande, o uguale per tutti nello stesso verso, la modalità senza adesivi andrebbe peggio di così. Con
  un errore comune di ±3° sul ginocchio la regola prudente al 60% porta comunque nel range 74–78% dei
  ciclisti, contro circa il 50% della regola precedente.
- **Prospettiva reale, abbigliamento, sfondo, luce, adesivi non trovati.** Qui gli adesivi sono sempre
  visibili.
- **Se il range 30–40° sia giusto per *quel* ciclista.** È un'indicazione di popolazione, con evidenza
  moderata su efficienza e prevenzione dei sovraccarichi del ginocchio, non una garanzia.
- **Gli altri consigli.** Busto, anca, reach, ginocchia in vista frontale e arretramento (KOPS) si basano su
  range della pratica dei fitter, non su studi che dimostrino che risolvono dolori o migliorano la
  prestazione. L'app ne indica la direzione in modo coerente, ma che risolvano il problema di quel ciclista
  si può verificare solo provando.
- **Dolori e fastidi** (mani che si addormentano, zona perineale, schiena, piedi). L'app non li conosce:
  serve un questionario iniziale (fase 2) e, in caso di dolore, un professionista.

## Il prossimo passo per avere numeri veri

La verifica che manca si fa con poche riprese vere: 10–20 ciclisti con adesivi. Per ognuno:

1. l'analisi dell'app con e senza adesivi sullo stesso video, che dà l'errore reale della modalità senza
   adesivi;
2. i punti segnati a mano sugli stessi fotogrammi (Kinovea, gratuito), che dà l'errore reale con adesivi;
3. due sessioni a distanza di qualche giorno, che danno la ripetibilità reale.

Con questi dati si sostituiscono i valori ipotizzati e si può dire con numeri propri quanto è precisa l'app.
