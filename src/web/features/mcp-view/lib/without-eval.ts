import { config } from "zod";

// The policy of a view refuses eval. Zod tries it as soon as a schema is made, to compile it, and the
// browser reports the attempt. So this is imported before anything that makes one.
config({ jitless: true });
