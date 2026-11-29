# Studio di affidabilità in simulazione

Generato da `tools/reliability-study.mjs` (300 ciclisti virtuali per prova, seme fisso, versione completa).

## 1. Accuratezza e ripetibilità delle misure

Ciclisti con flessione del ginocchio vera tra 22° e 48°, compensazione con la caviglia, ripresa entro 12° di sbieco (quello che lascia passare la guida dal vivo). Media dei due lati.

| Modalità | Errore medio ginocchio | Deviazione standard | 95% degli errori entro | Errore sella (DS) | Ripetibilità ginocchio (DS tra due sessioni) | Variazione minima rilevabile |
|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | 0.5° | 1.5° | ±3.0° | 1 ± 4 mm | 1.5° | 4.2° |
| Senza adesivi | 0.1° | 4.1° | ±8.1° | 1 ± 10 mm | 2.4° | 6.7° |

## 2. Le decisioni sulla sella sono giuste?

Per ogni ciclista l'app dice "alza", "abbassa", "da verificare" o "ok". Si confronta con la verità (range 30–40°).

| Modalità | Verità | n | Azione nella direzione giusta | Azione nella direzione sbagliata | "Da verificare" | "Ok" |
|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | sella alta (ginocchio < 27°) | 76 | 89% | 0% | 11% | 0% |
| Con adesivi (+ pedivella) | appena alta (27–30°) | 27 | 33% | 0% | 67% | 0% |
| Con adesivi (+ pedivella) | sella giusta (30–40°) | 82 | – | 4% | 48% | 49% |
| Con adesivi (+ pedivella) | appena bassa (40–43°) | 28 | 36% | 0% | 61% | 4% |
| Con adesivi (+ pedivella) | sella bassa (ginocchio > 43°) | 87 | 99% | 0% | 1% | 0% |
| Senza adesivi | sella alta (ginocchio < 27°) | 70 | 67% | 0% | 31% | 1% |
| Senza adesivi | appena alta (27–30°) | 18 | 33% | 0% | 56% | 11% |
| Senza adesivi | sella giusta (30–40°) | 81 | – | 5% | 58% | 37% |
| Senza adesivi | appena bassa (40–43°) | 37 | 16% | 0% | 65% | 19% |
| Senza adesivi | sella bassa (ginocchio > 43°) | 94 | 70% | 0% | 28% | 2% |

Per "sella giusta" la colonna "direzione sbagliata" indica qualsiasi modifica proposta come certa ("da fare"). Le modifiche "da valutare" per centrare il range sono nella colonna "Da verificare".

## 3. Seguendo l'app, la sella arriva nel range?

Ciclisti con sella sbagliata di 15–45 mm (in alto o in basso). L'utente applica la modifica proposta, al massimo 10 mm per volta come consiglia l'app, e rifà le riprese, fino a 6 sessioni. L'errore legato alla persona (abbigliamento, corporatura) resta uguale tra le sessioni.

| Modalità | Regola | Caviglia compensa | Arrivo nel range 30–40° | Arrivo entro 33–37° | Errore finale (mediana) | Sessioni (media) | Peggiorati | Usciti dal range |
|---|---|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | vecchia | sì | **53%** | 6% | 4.8° | 2.7 | 0% | 0% |
| Con adesivi (+ pedivella) | vecchia | no | **51%** | 8% | 5.0° | 2.7 | 0% | 0% |
| Con adesivi (+ pedivella) | nuova | sì | **100%** | 77% | 1.2° | 4.2 | 0% | 0% |
| Con adesivi (+ pedivella) | nuova | no | **100%** | 75% | 1.1° | 4.0 | 0% | 0% |
| Senza adesivi | vecchia | sì | **20%** | 6% | 7.7° | 2.1 | 0% | 0% |
| Senza adesivi | vecchia | no | **28%** | 8% | 7.7° | 2.2 | 0% | 0% |
| Senza adesivi | nuova | sì | **78%** | 41% | 2.5° | 4.4 | 1% | 5% |
| Senza adesivi | nuova | no | **77%** | 35% | 3.0° | 4.6 | 2% | 10% |

"Vecchia" = si modifica la sella solo quando l'app dice "da fare" (regola fino alla versione 6dd2b9c). "Nuova" = si applica la modifica proposta verso il centro del range anche nella zona incerta se la misura è precisa (adesivi). "Usciti dal range" = entrati nel range e poi usciti per una modifica successiva.

### Scenario realistico: sella regolata con la formula del cavallo e ritoccata a sensazione

Partenza: 0,883 × cavallo ± 15 mm di ritocchi personali. Poi l'utente segue l'app (regola nuova).

| Modalità | Nel range alla partenza | Nel range alla fine | Entro 33–37° alla fine | Peggiorati di oltre 1° | Usciti dal range | Sessioni (media) |
|---|---|---|---|---|---|---|
| Con adesivi (+ pedivella) | 41% | **100%** | 78% | 1% | 0% | 3.0 |
| Senza adesivi | 44% | **85%** | 46% | 12% | 3% | 3.7 |

## 4. Confronto con una formula statica (metro e cavallo)

Stessi ciclisti virtuali, sella regolata a 0,883 × cavallo (LeMond) o con il 109% (Hamley), senza nessuna ripresa.

| Metodo | Ginocchio risultante (media ± DS) | Nel range 30–40° | Sella troppo alta (< 30°) | Troppo bassa (> 40°) |
|---|---|---|---|---|
| LeMond 0,883 × cavallo | 33.5° ± 9.0° | 39% | 36% | 25% |
| Hamley 109% | 33.4° ± 8.5° | 44% | 34% | 22% |
| App senza adesivi, ciclo di correzione | | 78% | | |
| App con adesivi, ciclo di correzione | | 100% | | |

## 5. Quanto contano le correzioni di fase 1

Con adesivi, stessa ripresa con e senza l'adesivo sulla pedivella (che permette di correggere lo sbieco), sbieco fino a 20°.

| Adesivo sulla pedivella | Errore medio ginocchio | DS | 95% entro |
|---|---|---|---|
| sì (sbieco corretto) | 0.4° | 2.1° | ±4.0° |
| no | -0.1° | 2.2° | ±4.3° |

## 6. Falsi allarmi di asimmetria

Ciclisti perfettamente simmetrici: quante volte l'app segnala una differenza tra le gambe?

| Modalità | "Asimmetria" come azione da valutare | Solo informativa | Avviso di incoerenza DX/SX |
|---|---|---|---|
| Con adesivi (+ pedivella) | 4% | 1% | 8% |
| Senza adesivi | 2% | 18% | 3% |

