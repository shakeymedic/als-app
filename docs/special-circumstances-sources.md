# Special circumstance pathways: where each line comes from

Written 14 December 2026 with version 1.5. Change this file whenever the `specialCircumstances` table in `index.html`
changes.

**Rule.** Resuscitation Council UK (RCUK) 2025 takes precedence. Where the European Resuscitation Council (ERC) 2025
paper says something different or extra, the app shows it and names it. The app is an educational aid for trained
staff and does not replace local protocols.

## Sources

| Key | Source | How it was read |
| --- | --- | --- |
| RCUK | [RCUK 2025 Special circumstances guidelines](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/special-circumstances-guidelines) | Whole page, 14 Dec 2026 |
| TCA | [RCUK Adult traumatic cardiac arrest/peri-arrest algorithm 2025](https://www.resus.org.uk/sites/default/files/2025-10/Traumatic%20cardiac%20arrest%20algorithm%202025.pdf) | Whole chart, 14 Dec 2026 |
| ALS | [RCUK 2025 Adult advanced life support guidelines](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/adult-advanced-life-support-guidelines) | Stacked shocks sentence, 14 Dec 2026 |
| ANA | [RCUK Emergency treatment of anaphylaxis (2021)](https://www.resus.org.uk/library/additional-guidance/guidance-anaphylaxis/emergency-treatment) | Full guideline PDF, 14 Dec 2026 |
| ERC | [ERC Guidelines 2025: Special circumstances in resuscitation](https://doi.org/10.1016/j.resuscitation.2025.110753), Resuscitation 2025;215 Suppl 1:110753 | Summary recommendations and the passages quoted below. The whole 69 pages were **not** read line by line |
| PLS | RCUK 2025 Paediatric advanced life support guidelines | Paediatric wording was already in version 1.4. Re-read in full against the live RCUK page on 23 Dec 2026 (version 1.9) |

## Not verified, and deliberate choices

- The paediatric lines (see PLS above) were not re-checked against the RCUK page for this version.
- The ERC paper was read in its summary recommendations and the relevant passages, not in full.
- RCUK 2025 gives **no fibrinolytic dose** for pulmonary embolism and **names no antidotes**. The app shows an ERC
  example dose for alteplase beside "per local protocol", and shows no antidote doses (TOXBASE instead).
- The app **names no thoracostomy site** (the RCUK chart does not; ERC text describes the 4th intercostal space).
- Malignant hyperthermia has no treatment on the RCUK 2025 page; the whole pathway is ERC and is labelled as such.
- The lipid emulsion running total is an **estimate** from the times the bolus and infusion buttons were tapped.
- Eight pathways are adult only in the app (hyperthermia, malignant hyperthermia, coronary
  thrombosis, local anaesthetic toxicity, after cardiac surgery, catheter laboratory, haemodialysis, LVAD). They are
  **not offered in paediatric mode**, so that no fixed adult dose can appear there. Pregnancy is offered in paediatric
  mode and labelled as adult guidance (as in version 1.4). RCUK 2025 PLS does have short paediatric text on heat stroke,
  malignant hyperthermia and up to three stacked shocks in a monitored child; the app does not show it. No pathway is shown in newborn mode.
- The "elapsed time" clocks (thoracotomy 15 min, re-sternotomy 5 min) show the time since the record was started,
  which may be later than the loss of vital signs.

## Special causes

### Hypothermia (RCUK, ERC)

| In the app | Source sentence |
| --- | --- |
| Check vital signs for up to 1 minute | RCUK: "Check vital signs for up to 1 min in an unconscious hypothermic patient." |
| Measure core temperature with a low-reading thermometer and enter it | RCUK: "Measure core temperature with a low-reading thermometer to diagnose accidental hypothermia." |
| Rewarming: VA-ECMO at an ECPR centre; non-extracorporeal rewarming if a centre cannot be reached (e.g. 6 h) | RCUK: "Rewarm hypothermic arrested patients with veno-arterial extra-corporeal membrane oxygenation (VA-ECMO)." "Initiate non-extracorporeal life support rewarming if an ECPR centre cannot be reached within a reasonable time (e.g. 6 h)." |
| Consider a mechanical CPR device if transport is prolonged | RCUK: "Consider using a mechanical CPR device if transport is prolonged or if there are difficulties with the terrain." |
| HOPE score | RCUK: "Base in-hospital prognostication of successful rewarming on the Hypothermia Outcome Prediction after Extracorporeal Life Support (HOPE) score." |
| Below 30 °C: withhold adrenaline; 1 mg once 30 °C is reached unless ECPR is imminent. 30–35 °C: every 6–10 min | RCUK: "Give IV 1 mg adrenaline (1:10,000) once the core temperature reaches 30°C unless planning imminent initiation of ECPR. Increase administration intervals for adrenaline to 6-10 min if the core temperature is 30-35°C." |
| ERC position line: a single 1 mg dose may be reasonable below 30 °C if extracorporeal support is delayed | ERC text: where "extracorporeal life support is delayed, since shorter CPR duration might be associated with better outcome, it may be reasonable to administer 1 mg of adrenaline even at lower core" temperature. The RCUK rule is the one the app applies |
| One amiodarone 300 mg loading dose, further doses delayed until above 30 °C | RCUK: "Give a loading dose of 300 mg amiodarone if a shockable rhythm is present, but delay further doses until the core temperature exceeds 30°C." |
| VF after 3 shocks: delay further shocks until above 30 °C | RCUK: "Delay further defibrillation attempts if ventricular fibrillation (VF) persists after three shocks, until core temperature is > 30°C." |
| Below 28 °C: delayed or intermittent CPR | RCUK: "Delay CPR or use intermittent CPR in hypothermic cardiac arrest patients with a core temperature below 28°C when immediate or continuous CPR is not feasible." |
| "Not measured: below 30 °C / 30–35 °C" buttons | App design, so the rules can be applied without a thermometer. RCUK: "Use the Swiss Staging System if core temperature cannot be measured." The app does not show the staging system |

### Drowning (RCUK)

| In the app | Source sentence |
| --- | --- |
| Give 5 ventilations with 100% oxygen, then the standard algorithm | "Start with 5 ventilations using 100% oxygen when available, continue with standard CPR protocol." |
| Keep bag-valve-mask pressures low | "When delivering rescue breaths with a BVM, minimise ventilation pressures to avoid stomach inflation." |
| Follow the hypothermia pathway if hypothermia is recognised | "Follow the recommendations for hypothermia if hypothermia is recognised." |
| Consider ECPR per local protocol | "Consider ECPR if initial resuscitation is unsuccessful, in accordance with local protocols." |

### Hyperkalaemia (RCUK)

| In the app | Source sentence |
| --- | --- |
| Calcium chloride 10% 10 ml IV; sodium bicarbonate 50 mmol IV, separate line or flush | "hyperkalaemic cardiac arrest: administer 10 mL 10% calcium chloride IV and 50 mmol sodium bicarbonate IV, through separate lines or with a flush in between." |
| Soluble insulin 10 units with glucose 25 g IV | "Give 10 units soluble insulin and 25 g glucose IV for treatment of moderate hyperkalaemia (6.0-6.4 mmol L-1) and severe hyperkalaemia (> 6.5 mmol L-1)." |
| Consider dialysis | "Consider dialysis for patients with refractory severe hyperkalaemia." |
| Consider ECPR | "Consider extracorporeal life support (ECPR) in accordance with local protocols if the initial resuscitation attempt is unsuccessful." |

### Hypokalaemia (RCUK)

| In the app | Source sentence |
| --- | --- |
| Potassium chloride 20 mmol IV/IO over 2–3 min, then 10 mmol over 2 min, then monitor | "Give 20 mmol potassium chloride IV/IO over 2-3 min, followed by 10 mmol over 2 min in hypokalaemic cardiac arrest, then monitor K+ level and adjust infusion rate accordingly." |
| Correct magnesium at the same time | "Where appropriate, replace potassium and correct magnesium deficit concurrently." |
| PLS (added 23 Dec 2026): potassium 1 mmol/kg (max 30 mmol) at 2 mmol/min for 10 min, rest over 5–10 min; repeat until K+ > 2.5 mmol/L | PLS table 3: "In cardiac arrest associated with severe hypokalaemia (< 2.5 mmol L-1), give 1 mmol kg-1 (max 30 mmol) potassium at 2 mmol min-1 for 10 min followed by the rest of the dose (if necessary) in 5-10 min. Repeat, if necessary, until the serum potassium is > 2.5 mmol L-1." |
| PLS: magnesium sulphate 30–50 mg/kg IV for concurrent hypomagnesaemia | PLS: "Consider magnesium sulphate 30-50 mg kg-1 IV for concurrent hypomagnesaemia." |

### Hyperthermia, heat stroke (RCUK)

| In the app | Source sentence |
| --- | --- |
| Measure core temperature | "Measure core temperature to guide treatment." |
| Active cooling by the most rapid method | "With heat stroke, prioritise active cooling methods that achieve the most rapid cooling rate, such as application of ice and cold-water immersion." |
| Move to a cool environment | "Move patient to a cool environment." |

### Malignant hyperthermia (ERC only)

| In the app | Source sentence |
| --- | --- |
| Stop triggering agents: turn off and remove the vaporiser, change the ventilator circuit | ERC: "Stop triggering agents immediately. This includes turning off and removing vaporiser and changing the ventilator circuit." |
| Dantrolene 2.5 mg/kg IV as soon as possible | ERC: "Give IV 2.5 mg/kg dantrolene as soon as possible." |
| Active cooling; 100% oxygen and normocapnia by hyperventilation; change the ventilator or "change charcoal filters"; contact a malignant hyperthermia centre | ERC: "Start active cooling." "Give 100 % oxygen and aim for normocapnia using hyperventilation." "Change the ventilator. If the ventilator cannot be changed, change charcoal filters". Contacting a malignant hyperthermia centre is from the same ERC list |

### Pulmonary embolism (RCUK, ERC)

| In the app | Source sentence |
| --- | --- |
| Give a fibrinolytic drug per local protocol | RCUK: "Use fibrinolytic drugs for cardiac arrest when pulmonary embolism is the suspected cause of cardiac arrest." |
| "for example alteplase 50 mg IV bolus (ERC 2025)" | ERC reports regimens including "alteplase, bolus 50 mg IV with or without additional 50 mg after 30 min, or 0.6–1.0 mg/kg IV" and states that the best drug and dose are not established. RCUK gives no dose |
| Bedside echocardiography | RCUK: "Perform bedside echocardiography, looking for RV distention and failure, together with any other possible causes of cardiac arrest." |
| Known PE: surgical embolectomy or percutaneous mechanical thrombectomy | RCUK: "Use fibrinolytic drugs, surgical embolectomy, or percutaneous mechanical thrombectomy for cardiac arrest when pulmonary embolism is the known cause of cardiac arrest." |
| ECPR as rescue therapy | RCUK: "Consider ECPR as a rescue therapy for selected patients with cardiac arrest when conventional CPR is failing in settings in which it is implemented." |
| Clock after thrombolysis; reminder at End Arrest before 60 min | RCUK: "In select patients with suspected pulmonary embolism, consider CPR for 60-90 min after administration of thrombolytic drugs." |
| ETCO2 below 1.7 kPa (13 mmHg) may support the diagnosis | RCUK: "Low ETCO2 values (< 1.7 kPa/13 mmHg) in the presence of confirmed tracheal intubation, appropriate minute volume and high-quality chest compressions may support a diagnosis of pulmonary embolism, although it is a non-specific sign." |

### Coronary thrombosis (RCUK)

| In the app | Source sentence |
| --- | --- |
| Activate the STEMI network, plan transfer to a PCI-capable centre | "Transfer the patient to a centre with PCI capability and activate existing STEMI networks in case of ST-elevation or suspected ongoing ischaemia." |
| No sustained ROSC: transfer with ongoing CPR for consideration of angiography or ECPR | "Unless ongoing resuscitation is considered futile, transfer patients without sustained ROSC with ongoing CPR to a PCI centre for consideration for angiography or ECPR, depending on available resources and team expertise." |
| After ROSC: angiography within 120 min with ST elevation; consider it without ST elevation if unstable or ongoing ischaemia | "Perform immediate coronary angiography (and PCI if required) within 120 min of diagnosis." "Consider immediate coronary angiography (and PCI if required) if the patient is haemodynamically unstable or shows signs of ongoing ischaemia." |

### Toxins (RCUK)

| In the app | Source sentence |
| --- | --- |
| Protect yourself | "Ensure your personal safety, as direct skin contact (e.g. mouth-to-mouth ventilation) might transmit toxic agents." |
| Consult TOXBASE or the poisons centre | "Consult regional or national poison centres for information on the treatment of the poisoned patient (e.g. Toxbase)." |
| Give the antidote as soon as possible (no doses in the app) | "Administer antidotes, where available, as soon as possible." |
| Decontamination and enhanced elimination | "Reduce absorption, consider using specific treatment measures as antidotes, decontamination and enhanced elimination." |
| Prolonged resuscitation; reminder at End Arrest | "Be prepared to continue resuscitation for a prolonged period of time, as the toxin concentration may fall as it is metabolised or excreted during extended resuscitation measures." |

### Local anaesthetic toxicity (RCUK, ERC)

| In the app | Source sentence |
| --- | --- |
| Stop the local anaesthetic | RCUK: "Stop the local anaesthetic if possible." |
| Adrenaline 1 mcg/kg or less instead of 1 mg | RCUK: "Give a lower adrenaline dose (≤ 1 mcg kg-1 instead of 1 mg IV bolus)." |
| 20% lipid emulsion bolus 1.5 ml/kg, then infusion 15 ml/kg/h | RCUK: "Give an initial intravenous bolus of 1.5 mL kg-1 20% lipid emulsion followed by an infusion at 15 mL kg-1 h-1." "Over 1 min" is from ERC: "Give an initial IV bolus of 20 % lipid emulsion at 1.5 mL kg-1 over 1 min, followed by an infusion at 0.25 mL kg-1 min-1" (0.25 ml/kg/min is the same as 15 ml/kg/h) |
| No ROSC at 5 min: double the infusion to 30 ml/kg/h, up to two further boluses at 5-min intervals | RCUK: "If ROSC has not been achieved at 5 min, double the rate of lipid infusion, and give a maximum of two additional lipid boluses at 5 min intervals until ROSC has been achieved." |
| Maximum 12 ml/kg | RCUK: "Continue the infusion until the patient is stable or has received a maximum of 12 mL kg-1 of lipid emulsion." |
| Hyperventilate if metabolic acidosis; benzodiazepine for seizures | RCUK: "Hyperventilate the patient to increase plasma pH if metabolic acidosis is present." "Treat seizures by administering benzodiazepines." |
| Prolonged resuscitation and ECPR; reminder at End Arrest | RCUK: "Consider prolonged resuscitation (> 1 h) and ECPR." |

### Traumatic arrest (TCA chart, RCUK, ERC)

| In the app | Source sentence |
| --- | --- |
| Eight tick buttons: haemorrhage control, airway and oxygenation, left and right thoracostomy, relieve tamponade (thoracotomy), proximal vascular control, pelvic splint, blood products | TCA chart: "Control external catastrophic haemorrhage", "Secure airway and maximise oxygenation", "Bilateral chest decompression (thoracostomies)", "Relieve tamponade (penetrating chest injury)", "Proximal vascular control (manual aortic compression)", "Pelvic splint", "Blood products/massive haemorrhage protocol". The chart's single bilateral decompression box is split into left and right so each side is time-stamped |
| Reversible causes take priority over chest compressions; by clinical priority, not in sequence | TCA chart: "Prioritise treatment of reversible causes over chest compressions"; "Perform interventions based on clinical priority, not sequential" |
| Adrenaline prompt kept at the standard times but smaller | TCA chart continues with adult ALS. ERC: "The primary aim in traumatic cardiac arrest is to identify and treat any reversible cause which should take preference over inotrope/vasopressor" use; the paper describes the role of inotropes and vasopressors in traumatic cardiac arrest as unclear. The demotion of the prompt is the app owner's decision (14 Dec 2026) |
| Thoracotomy needs expertise, equipment, environment and elapsed time less than 15 min (wording changed 23 Dec 2026 from "no longer than") | TCA chart: "Expertise? Equipment? Environment? Elapsed time? < 15 min". ERC "four E rule": elapsed time before "resuscitative thoracotomy should not be longer than 15 min" |
| After ROSC: damage control surgery / resuscitation. No ROSC: consider termination | TCA chart: "In-hospital: Damage control surgery/resuscitation"; "Consider termination of resuscitation" |

### Anaphylaxis (RCUK, ANA)

| In the app | Source sentence |
| --- | --- |
| Remove or stop the trigger | RCUK: "Remove or stop the trigger if immediately feasible." |
| IV or IO adrenaline at cardiac arrest doses | ANA: "Once cardiac arrest has occurred, absorption of adrenaline given by the intramuscular route will not be reliable". "Use IV or intraosseous (IO) adrenaline at doses recommended in advanced life support guidelines." |
| Fluid 500–1,000 ml boluses; large volumes may be needed (3–5 L) | ANA: "give a rapid IV fluid bolus (10 mL/kg in a child or 500 – 1 000 mL in an adult)". "A large volume (up to 3 – 5 litres in adults) may be needed" |
| Consider prolonged resuscitation / ECPR; reminder at End Arrest | ANA: "Prolonged resuscitation may be successful". Extracorporeal CPR wording was already in version 1.4 |

## Special settings

### After cardiac surgery (RCUK, ALS)

| In the app | Source sentence |
| --- | --- |
| Confirm arrest; ultrasound | "Confirm cardiac arrest by clinical signs and pulseless pressure waveforms." "Consider ultrasound to identify reversible causes." |
| Up to 3 stacked shocks for initial VF/pVT | "Provide up to 3 consecutive shocks in initial VF/pVT." |
| Stacked shocks counted as the first shock for adrenaline and amiodarone | ALS: "For the purposes of adrenaline and amiodarone administration, the initial stacked shocks should be counted as the first shock in the ALS algorithm." |
| Epicardial pacing | "Pause epicardial pacing to exclude an underlying shockable rhythm and then adjust to maximum output in asystole or extreme bradycardia." |
| Re-sternotomy within 5 min (up to 10 days), then internal cardiac massage | "Perform re-sternotomy up to 10 days post-surgery within 5 min." "Provide internal cardiac massage once the chest is reopened." |
| Adrenaline 0.05–0.1 mg IV | "Reduce IV adrenaline dose (0.05-0.1 mg)." |
| Consider ECPR | "Consider ECPR for prolonged resuscitation or minimally invasive cases where reopening may be delayed." |

### Catheter laboratory (RCUK, ALS)

| In the app | Source sentence |
| --- | --- |
| 3 consecutive shocks for an initial shockable rhythm | "Apply 3 consecutive shocks in case of an initial shockable rhythm." |
| Echocardiography; pacing; mechanical CPR; ECPR | "Consider echocardiography in case of haemodynamic instability or suspected complications." "Consider external or transvenous pacing for extreme bradycardia." "Mechanical CPR, if manual compression is not feasible or safe for the provider." "ECPR in selected patients with refractory cardiac arrest" |

The app asks after each stacked shock whether the rhythm is still VF/pVT, so fewer than three can be given.

### Haemodialysis (RCUK)

| In the app | Source sentence |
| --- | --- |
| Four actions | "Assign a trained dialysis operative to operate the dialysis machine." "Stop dialysis and return the patient's blood volume with a fluid bolus." "Disconnect from dialysis machine (unless defibrillation-proof) and beware of wet surfaces." "Leave dialysis access open and use it for drug administration." |
| After ROSC line | "Dialysis may be required in the early post-resuscitation period." |

### LVAD (RCUK)

| In the app | Source sentence |
| --- | --- |
| Three actions | "Immediately activate specialised teams for unresponsive LVAD patients." "Troubleshoot device issues as a priority, following relevant protocols." "Start CPR while simultaneously attempting to restore device function if multiple rescuers are available." "Consider delaying CPR for up to 2 min to attempt device restoration if a single rescuer is present." |

## Special patient groups

### Asthma (RCUK, ERC)

| In the app | Source sentence |
| --- | --- |
| Five actions | RCUK: "Treat life-threatening hypoxia with 100% oxygen." "Check for evidence of pneumothorax and tension pneumothorax." "Exclude anaphylaxis as a precipitating cause." "Provide endotracheal intubation (due to high inflation pressures)." "Consider manual decompression and disconnection from ventilator to manage dynamic hyperinflation." |
| Ventilate at 8–10 breaths per minute | ERC: "Ventilating the lungs with a slower respiratory rate of 8–10 breaths per minute". Not on the RCUK page |
| Consider ECPR | RCUK: "Consider ECPR in accordance with local protocols if initial resuscitation efforts are unsuccessful." |

### Pregnancy (RCUK, ERC)

| In the app | Source sentence |
| --- | --- |
| Manual left uterine displacement above 20 weeks (was "from 20 weeks" until 23 Dec 2026), kept up throughout | RCUK: "Above 20 weeks gestation, relieve aortocaval compression as early as possible and maintain it throughout resuscitation. Manual left uterine displacement in maternal cardiac arrest is preferred over the lateral tilt" |
| Call the obstetric and neonatal teams | ERC: "Early involvement of obstetric, anaesthetic, critical care, and neonatal teams." |
| Prepare for resuscitative hysterotomy now; perform as soon as possible | RCUK: "Resuscitative hysterotomy is a time-sensitive intervention. Preparation to perform the procedure should be undertaken early; it should be performed as soon as possible, at the site of cardiac arrest by a skilled team." |
| "As soon as possible after the 2nd CPR cycle"; alert from the 3rd cycle | The app owner's settled wording, already in the app before this version. RCUK gives no cycle number |
| IV/IO access above the diaphragm | ERC: "Consider IV/IO access above the diaphragm if possible" |
| The 4 Ps | RCUK: "seek pregnancy-specific causes of cardiac arrest, the 4Ps: Pre-eclampsia and eclampsia, Puerperal sepsis, Placental and uterine complications, and Peripartum cardiomyopathy." |
