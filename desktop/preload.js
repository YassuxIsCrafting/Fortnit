// Pont entre l'appli Windows et la page du jeu.
// Quand Gru Launcher lance le jeu, la page peut demander les avantages du joueur (passe de combat offert,
// abonnement…). Le jeton du launcher reste dans l'appli : la page ne reçoit que la réponse.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("gruLauncher", {
  // Renvoie { plan, perks: { battle_pass, … }, gifts: ["battle_pass"], player } ou null hors du launcher.
  player: () => ipcRenderer.invoke("gru:player"),
});
