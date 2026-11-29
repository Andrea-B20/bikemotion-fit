# Studio di affidabilità in simulazione

Generato da `tools/reliability-study.mjs` (300 ciclisti virtuali per prova, seme fisso, versione completa).

## 1. Accuratezza e ripetibilità delle misure

Ciclisti con flessione del ginocchio vera tra 22° e 48°, compensazione con la caviglia, ripresa entro 12° di sbieco (quello che lascia passare la guida dal vivo). Media dei due lati.

| Modalità | Errore medio ginocchio | Deviazione standard | 95% degli errori entro | Errore sella (DS) | Ripetibilità ginocchio (DS tra due sessioni) | Variazione minima rilevabile |
|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | 0.3° | 1.6° | ±3.3° | 1 ± 4 mm | 1.6° | 4.4° |
| Senza adesivi | -0.2° | 3.9° | ±7.9° | 0 ± 9 mm | 2.6° | 7.1° |

## 2. Le decisioni sulla sella sono giuste?

Per ogni ciclista l'app dice "alza", "abbassa", "da verificare" o "ok". Si confronta con la verità (range 30–40°).

| Modalità | Verità | n | Azione nella direzione giusta | Azione nella direzione sbagliata | "Da verificare" | "Ok" |
|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | sella alta (ginocchio < 27°) | 83 | 90% | 0% | 10% | 0% |
| Con adesivi (+ pedivella) | appena alta (27–30°) | 22 | 23% | 0% | 77% | 0% |
| Con adesivi (+ pedivella) | sella giusta (30–40°) | 86 | – | 1% | 47% | 52% |
| Con adesivi (+ pedivella) | appena bassa (40–43°) | 31 | 45% | 0% | 55% | 0% |
| Con adesivi (+ pedivella) | sella bassa (ginocchio > 43°) | 78 | 96% | 0% | 4% | 0% |
| Senza adesivi | sella alta (ginocchio < 27°) | 77 | 75% | 0% | 21% | 4% |
| Senza adesivi | appena alta (27–30°) | 20 | 5% | 0% | 60% | 35% |
| Senza adesivi | sella giusta (30–40°) | 79 | – | 4% | 52% | 44% |
| Senza adesivi | appena bassa (40–43°) | 25 | 28% | 0% | 56% | 16% |
| Senza adesivi | sella bassa (ginocchio > 43°) | 99 | 63% | 0% | 36% | 1% |

Per "sella giusta" la colonna "direzione sbagliata" indica qualsiasi modifica proposta come certa ("da fare"). Le modifiche "da valutare" per centrare il range sono nella colonna "Da verificare".

## 3. Seguendo l'app, la sella arriva nel range?

Ciclisti con sella sbagliata di 15–45 mm (in alto o in basso). L'utente applica la modifica proposta, al massimo 10 mm per volta come consiglia l'app, e rifà le riprese, fino a 6 sessioni. L'errore legato alla persona (abbigliamento, corporatura) resta uguale tra le sessioni.

| Modalità | Regola | Caviglia compensa | Arrivo nel range 30–40° | Arrivo entro 33–37° | Errore finale (mediana) | Sessioni (media) | Peggiorati | Usciti dal range |
|---|---|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | vecchia | sì | **50%** | 6% | 5.1° | 2.7 | 0% | 0% |
| Con adesivi (+ pedivella) | vecchia | no | **49%** | 10% | 5.0° | 2.6 | 0% | 0% |
| Con adesivi (+ pedivella) | nuova | sì | **99%** | 74% | 1.3° | 4.1 | 0% | 0% |
| Con adesivi (+ pedivella) | nuova | no | **99%** | 72% | 1.1° | 4.1 | 0% | 0% |
| Senza adesivi | vecchia | sì | **25%** | 7% | 7.5° | 2.0 | 0% | 0% |
| Senza adesivi | vecchia | no | **26%** | 10% | 7.4° | 2.2 | 0% | 0% |
| Senza adesivi | nuova | sì | **78%** | 35% | 2.8° | 4.5 | 0% | 7% |
| Senza adesivi | nuova | no | **77%** | 40% | 2.6° | 4.6 | 0% | 7% |

"Vecchia" = si modifica la sella solo quando l'app dice "da fare" (regola fino alla versione 6dd2b9c). "Nuova" = si applica la modifica proposta verso il centro del range anche nella zona incerta se la misura è precisa (adesivi). "Usciti dal range" = entrati nel range e poi usciti per una modifica successiva.

### Scenario realistico: sella regolata con la formula del cavallo e ritoccata a sensazione

Partenza: 0,883 × cavallo ± 15 mm di ritocchi personali. Poi l'utente segue l'app (regola nuova).

| Modalità | Nel range alla partenza | Nel range alla fine | Entro 33–37° alla fine | Peggiorati di oltre 1° | Usciti dal range | Sessioni (media) |
|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | 38% | **98%** | 79% | 2% | 0% | 3.0 |
| Senza adesivi | 30% | **86%** | 39% | 7% | 2% | 3.9 |

## 4. Confronto con una formula statica (metro e cavallo)

Stessi ciclisti virtuali, sella regolata a 0,883 × cavallo (LeMond) o con il 109% (Hamley), senza nessuna ripresa.

| Metodo | Ginocchio risultante (media ± DS) | Nel range 30–40° | Sella troppo alta (< 30°) | Troppo bassa (> 40°) |
|---|---|---|---|---|
| LeMond 0,883 × cavallo | 32.9° ± 9.0° | 42% | 36% | 23% |
| Hamley 109% | 33.0° ± 8.7° | 44% | 35% | 20% |
| App senza adesivi, ciclo di correzione | | 78% | | |
| App con adesivi, ciclo di correzione | | 99% | | |

## 5. Quanto contano le correzioni di fase 1

Con adesivi, stessa ripresa con e senza l'adesivo sulla pedivella (che permette di correggere lo sbieco), sbieco fino a 20°.

| Adesivo sulla pedivella | Errore medio ginocchio | DS | 95% entro |
|---|---|---|---|
| sì (sbieco corretto) | 0.4° | 2.5° | ±4.8° |
| no | -0.3° | 2.5° | ±4.8° |

## 6. Falsi allarmi di asimmetria

Ciclisti perfettamente simmetrici: quante volte l'app segnala una differenza tra le gambe?

| Modalità | "Asimmetria" come azione da valutare | Solo informativa | Avviso di incoerenza DX/SX |
|---|---|---|---|
| Con adesivi (+ pedivella) | 5% | 1% | 2% |
| Senza adesivi | 3% | 17% | 3% |

