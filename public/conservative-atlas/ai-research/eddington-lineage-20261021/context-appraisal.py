import json,csv,re,unicodedata,hashlib
from pathlib import Path
R=Path(__file__).parent;OUT=R/'snapshot';OUT.mkdir(exist_ok=True)
# Parent inspected focal source pp263–280; bibliography pp280–283. Role labels
# are provisional scholarly appraisals, not classifications learned from a model.
roles={
'Aakhus2007':('analytical framework',[264,266],'Adopts communication as design; framing intervention as redesigning interactivity.','Adoption of an approach does not establish use of every proposition or procedure.'),
'AakhusRumsey2010':('explicit extension',[266],'Explicitly extends an application of CAD from an online cancer support community to organizational cultural conflict.','Extension of perspective; no claim of identical data-analysis procedure.'),
'Barbour2018':('conceptual elaboration',[266],'Explains design of communication and collective organizational interactivity.','Clarifying framework; not established as origin of CAD.'),
'Bowman2012':('problem framing',[264],'Cited in discussing representation and recruitment responses to diversity problems.','Focal criticism of a numbers-only framing should not be attributed as the entire argument of this cited original.'),
'Brown2008':('design rationale and tools',[264,266,267],'Empathy, human needs, innovation and design tools motivate intervention.','Actual curriculum provenance is separately attributed to Stanford materials and practitioner consultation.'),
'Brown2009':('design rationale',[264,267],'Human-centered design and organizational innovation rationale.','Keep book and Brown/Katz2011 publication distinct.'),
'BrownKatz2011':('discussion support',[279],'Supports empathic, human-centered framing of design and disruption.','Discussion use alone cannot establish initial study-design influence.'),
'Buchanan1992':('problem definition',[264],'Supplies wicked-problem framing and relation to higher-level organizational problems.','Conceptual use in focal paper; original interpretation needs separate appraisal.'),
'Buchanan2015':('management background',[266],'Situates design thinking in management and organizational transformation.','Background usefulness does not establish implementation of its model.'),
'Buzzanell2017':('integrative conceptual foundation',[263,264,266,267,279,280],'Links communication, design, structurally embedded D&I conflict and empathy.','A central textual integration; reference-list length is not a measure of this contribution.'),
'Chang2013':('prior application',[266],'Prior organizational design application used to establish the range of design practices.','Analogy rather than demonstrated procedural borrowing.'),
'Chesler2019':('domain background',[265],'BME diversity and demographic context.','Contextual source, not a causal explanation of observed department differences.'),
'CorbinStrauss2015':('research analysis procedure',[269],'Explicitly reports constant-comparative analysis of19 interviews, initial coding then broader categories.','Does not establish a complete grounded-theory design or correct implementation; exact2015 edition unresolved in graph.'),
'Corple2019':('domain and project continuity',[265],'BME culture/capital context and a related team study.','Potential shared project/data; not independent corroboration without overlap appraisal.'),
'Coyne2005':('problem definition and interpretation',[267,279],'Wicked problems as reformulable, without a simple stopping rule; helps interpret underlying organizational issues.','Preserve publisher-year discrepancy; not proof that each focal problem meets all theoretical criteria.'),
'Dryburgh1999':('empirical domain background',[265],'Gendered professionalization in engineering.','Grouped citation; do not distribute every claim in the paragraph to every cited work.'),
'Dym1999':('domain practice background',[267],'Design already appears in engineering teaching and curricula.','Establishes contextual suitability, not intervention effectiveness.'),
'Eddington2019':('prior project',[267],'Earlier design-thinking work addressing D&I barriers in a legacy engineering program.','Project overlap and indexed-versus-printed year discrepancy remain explicit.'),
'Eddington2018':('empirical domain context',[272],'Cited in description of ECE international representation and low representation of women.','Direct body occurrence located; possible project overlap not evaluated.'),
'ElsbachStigliani2018':('background and critical qualification',[266,278],'Uses design/culture review, then qualifies its stated effect of design tools: culture must enable design for change.','Claim is a boundary-condition argument; novelty and fairness to the original review not independently established.'),
'FairhurstPutnam2019':('conceptual vocabulary',[264,267],'Distinguishes everyday discourses from larger institutional Discourses.','Does not establish adoption of the cited work’s whole integrative methodology.'),
'Falkenheim2017':('demographic background',[265],'Context for persistent representation and inclusion challenges in engineering.','2013 indexed report is not silently substituted for printed2017 report.'),
'Faulkner2009a':('empirical domain background',[265],'Gendered engineering workplace norms.','Two Faulkner papers remain distinct; grouped passage attribution.'),
'Faulkner2009b':('empirical domain background',[265],'Gender authenticity and visibility/invisibility dynamics.','Two Faulkner papers remain distinct; context is not direct intervention design.'),
'Fiske2012':('background problem framing',[263],'Supports discussion of skepticism or hostility around D&I.','May become structurally prominent through extensive indexing without being the focal analytical framework.'),
'GalliSuteu2013':('prior application and implications',[266,279],'Design, conflict and disruption as related organizational applications.','Analogy and discussion-level support.'),
'Gelfand2011':('applied interpretive framework',[278],'Tightness–looseness interprets perceived limits and possibilities of change in the two programs.','Cross-level transfer from original framework requires appraisal. Footnote says2010 while bibliography says2011; retained as focal inconsistency.'),
'Godfrey2007':('empirical domain background',[265],'Engineering cultures and gendered experience.','Provider year2020 differs from printed2007; identity verified by title/author and conference context, no metadata year overwrite.'),
'GodfreyParker2010':('domain conceptual foundation',[265],'Engineering cultural landscape, hierarchy, epistemologies, technical versus social skills.','Contextual explanatory framework; not proven cause of this study’s findings.'),
'Gray2007':('conflict definition',[264,267],'Intractability, escalation and persistent conflict frame wicked organizational problems.','Indexed title Introduction differs from printed full article title but printed DOI retained.'),
'Harrison2014':('prior CAD application',[266],'Micro-level organ-donation intervention illustrates reflective design and theory/practice relations.','Illustrative comparator; no demonstrated replication of its research procedure.'),
'HowWhy':('intervention tool',[266,269,273,274],'How/why laddering is identified as a design tool, appears in session4, and is discussed in the results.','Historical web version not recovered; current material is not assumed identical.'),
'JacksonAakhus2014':('CAD background',[266],'Reflective design in communication and complex problems.','Supports rationale; focal paper explicitly identifies other CAD works for adoption and extension.'),
'JesiekJamieson2017':('historical domain background',[265,272],'ECE disciplinary fragmentation and specialization help situate cultural norms.','Contextual account; no causal attribution of observed group differences.'),
'Keyton2011':('culture foundation',[267],'Culture as shared, reproduced rules, norms and values.','Exact2011 edition unresolved; older edition not merged.'),
'Keyton2014':('research evidence rationale',[269],'Shared understandings of experience justify examining culture through participants’ accounts.','Rationale for evidence source is distinct from coding procedure.'),
'Lee2019':('critical problem framing',[264],'Moves beyond numbers/pipeline toward lived experiences and participation.','A framing source; focal study does not validate every proposed participation paradigm.'),
'Lewrick2018':('design tools background',[266],'Design practice and tool examples.','Exact full author/edition identity not established; no silent title-only book match.'),
'Liedtka2018':('practical implications',[279],'Design helps surface hidden needs and tensions.','Discussion support; not established as initial intervention source.'),
'Lohr2017':('discussion integration',[279,280],'Conflict-management systems, conflict competence, support structures and common language.','The cited project context differs from departmental design sessions.'),
'LongMejia2016':('empirical domain background',[265],'Institutional barriers and racialization in engineering.','Grouped contextual citation, not causal attribution.'),
'MalterudNicotera2020':('discussion integration',[279],'Structural conflict and constrained organizational cultures.','Interpretive extension; no claim that nursing and engineering contexts are equivalent.'),
'Martin2007':('management background',[267],'Leadership and management uses of design.','Two indexed digests are not substituted for the printed Harvard Business Review article.'),
'MumbyClair1997':('culture power and conflict foundation',[267,279],'Contested organizational realities, in/outgroups and sites of struggle.','Chapter identity and original pages not independently retrieved.'),
'Nicotera2015':('interpretation and implications',[278,279],'Structure/agency constraints and other mechanisms supporting change.','Discussion use does not prove initial design influence.'),
'NicoteraMahon2012':('agency and structure interpretation',[278],'Agency/structure relation helps explain constraints on change.','Nested Sewell1992 attribution is indirect and absent from focal bibliography; no direct focal->Sewell edge.'),
'Parker2000':('explicit conceptual borrowing',[267],'Explicitly borrows a locally produced, contested conception of organizational culture.','Definition adoption is distinct from adopting a full analysis method.'),
'Paul2016':('conflict framing',[267],'Perspective-dependence of organizational cultural conflict.','Background framing; breadth of cited contribution not appraised.'),
'Pawley2019':('empirical domain background',[265],'Gendered and racialized engineering structures.','Original empirical scope must be preserved when interpreting generalization.'),
'Schein2004':('culture foundation',[267],'Shared organizational rules/norms/values.','Exact2004 edition unresolved; index maps to1985 work and this is not accepted as equivalent.'),
'Sue2010':('background problem framing',[263],'Microaggressions and difficult D&I conversations.','Book distinguished from review by another author; any graph identity must come from snapshot.'),
'Thompson2014':('prior CAD application and implications',[266,280],'Participatory learning-space design, co-created language and joint needs.','Analogy/interpretation rather than verified procedural replication.'),
'Tonso2006':('empirical domain background',[265],'Engineer identity and visibility/invisibility of women.','Original setting and distinct mechanisms remain to be appraised.'),
'Tools':('explicit curriculum materials',[268],'Curriculum explicitly built from Stanford d.school materials and templates alongside practitioner consultation.','Historical2017–2018 material versions unknown; practitioner input remains nonpublication provenance.'),
'Vallacher2010':('conflict definition',[264],'Footnote defines intractable conflict in dynamical-system terms.','Definition does not establish use of a dynamical-systems empirical model.'),
'Yoder2019':('demographic background',[265],'BME degree representation contextualizes diversity problems.','Exact report unresolved; do not substitute another year’s report.'),
'Zoltowski2017':('project and conceptual continuity',[264,267],'Professional formation, D&I and design-thinking rationale.','Same-project provenance and indexed/printed year discrepancy; no independent corroboration claimed.'),
'Zoltowski2012':('human-centered design implications',[280],'Supports empathy, humility and creativity in design.','Discussion-level support; no adoption of the original study’s full framework established.')}
refs=list(csv.DictReader((R/'printed-bibliography.tsv').open(encoding='utf-8'),delimiter='\t'))
assert set(roles)=={r['key']for r in refs}
out=[]
for ref in refs:
 category,pages,claim,limit=roles[ref['key']]
 out.append({**ref,'role':category,'focal_printed_pages':pages,'appraisal':claim,'alternative_or_limit':limit,'evidence_type':'parent inspected focal published text; literature specialist consulted on selected excerpts','cited_original_fulltext_appraised':ref['key']in ['Aakhus2007','AakhusRumsey2010'],'classification_status':'provisional scholarly appraisal; no classifier performance claim'})
(OUT/'citation-context-appraisal.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
with (OUT/'citation-context-appraisal.csv').open('w',encoding='utf-8-sig',newline='')as f:
 w=csv.DictWriter(f,fieldnames=['key','year','title','doi','role','focal_printed_pages','appraisal','alternative_or_limit']);w.writeheader();w.writerows({k:v for k,v in r.items()if k in w.fieldnames}for r in out)
print('Appraised',len(out),'printed bibliography entries; parent inspected full focal text; two predecessor originals inspected in scoped passages.')
