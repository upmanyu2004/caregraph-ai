export const personas: Record<
  string,
  [string, string, string, number?, number?]
> = {
  navigator: ["coordinator", "community", "Community coordinator"],
  family: ["patient", "central", "Caregiver demo", undefined, 21],
  relief: ["nurse", "central", "Relief nurse", 26],
  primary: ["doctor", "community", "Community doctor", 1],
  outreach: ["patient", "community", "Community patient", undefined, 701],
  heart: ["specialist", "heart", "Heart Institute specialist", 1],
  heartdesk: ["reception", "heart", "Heart Institute reception"],
  communitydesk: ["reception", "community", "Community reception"],
  heartstore: ["inventory", "heart", "Heart Institute stock"],
  secondlab: ["laboratory", "central", "Lab reviewer"],
  manager: ["hospital", "heart", "Heart Institute administrator"],
};
