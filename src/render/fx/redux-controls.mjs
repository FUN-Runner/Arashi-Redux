// SPDX-License-Identifier: GPL-2.0-only
export const STUDY_SECTIONS=[
  ['Intensity',[
    ['energy','Effect intensity',0,150],['lines','Line weight',70,170],['surfaces','Surface strength',0,160],['halo','Tight halo',0,100],
  ]],
  ['Surfaces',[
    ['palette','Field colours',[['spectrum','Spectral palette'],['original','Original-led palette']]],
    ['surfaceMode','Surface behaviour',[['static','Static'],['flowing','Flowing colour'],['reactive','Gameplay reactive']]],
    ['activity','Surface activity',0,100],['lane','Reactive lane lighting'],['object','Shaded object interiors'],['details','Secondary geometry'],
    ['motion','Decorative motion'],['depthWeight','Depth-tapered lines'],['rimAlerts','Near-rim danger markers'],['enemyAnim','Animated enemy interiors'],
    ['hitFeedback','Contact edge highlight'],['evolve','Evolving field colours'],
  ]],
  ['Enemy treatments',[
    ['enemyDesign','Enemy silhouettes',[['redux','New Redux chassis'],['original','Original silhouettes']]],
    ['enemyStyle','Enemy materials',[['original','Original palette'],['class','Class-specific accents'],['faceted','Faceted armour'],['vertices','Illuminated vertices']]],['enemyAccent','Accent strength',0,100],
  ]],
  ['Gameplay effects',[
    ['playerDesign','Player chassis',[['wing','Swept wing'],['split','Split wing'],['original','Original']]],
    ['projectileDesign','Enemy plasma',[['dart','Plasma dart'],['orb','Charged core'],['original','Original']]],
    ['spikeDesign','Spikes',[['needle','Shaded needle'],['line','Highlighted line'],['original','Original']]],
    ['zapDesign','Superzapper',[['cascade','Lane cascade'],['original','No added cascade']]],
    ['deathDesign','Ship destruction',[['shards','Fragment burst'],['original','Standard fragments']]],
    ['shellDesign','Title / menus',[['material','Matched material'],['original','Original treatment']]],
  ]],
  ['Fragment study',[
    ['particleDepth','Debris response',[['screen','Screen-space'],['depth','Depth-scaled motion']]],['particleSpeed','Fragment speed',25,175],['particleLife','Fragment life',25,175],
    ['particleSize','Fragment size',25,175],['particleSpin','Fragment spin',0,175],
  ]],
  ['Transitions',[
    ['transitionStars','Transition stars',[['streaks','Spectral streaks'],['points','Luminous points']]],['starStreak','Travel streak length',0,100],
  ]],
  ['Background & HUD',[
    ['background','Background',[['black','Black'],['depth','Subtle depth'],['stars','Sparse stars']]],['backgroundStrength','Background strength',0,100],
    ['hud','HUD strokes',[['original','Original'],['bright','Crisp bold']]],['scoreFeedback','Score feedback',[['off','Off'],['on','Score indicator']]],['reduced','Reduced motion / no added flashes'],
  ]],
  ['Archived approved effects',[
    ['shot','Player fire',[['original','Original spots'],['streak','Tapered streak'],['short','Short tracer']]],
    ['debris','Destruction',[['off','Original only'],['spray','Fine vector spray'],['coarse','Coarse fragments']]],
    ['trails','Ship trails',[['off','Off'],['subtle','Subtle (default)'],['long','Extended (muted)']]],
  ]],
];
