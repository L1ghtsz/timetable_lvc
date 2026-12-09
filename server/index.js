import { createApp } from "./src/app.js";
import { loadConfig } from "./src/config.js";
import { cleanupExpiredJobs } from "./src/jobs.js";

const config = loadConfig();
const app = createApp(config);

cleanupExpiredJobs(config.jobsDir, config.jobTtlHours);
setInterval(() => cleanupExpiredJobs(config.jobsDir, config.jobTtlHours), 10 * 60 * 1000).unref();

app.listen(config.port, () => {
  console.log(`Timetable server listening on http://localhost:${config.port}`);
});
