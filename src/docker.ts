// La misma compilación permite comprobar la ruta de audio sin iniciar Discord.
if (Bun.argv[2] === "diagnose") {
  Bun.argv.splice(2, 1);
  await import("./diagnose");
} else {
  await import("./main");
}

export {};
