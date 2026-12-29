// A refusal in words a person can act on.
import { invalid } from "@earendil-works/pi-roam/v1";

export const refused = (why: string) => invalid("args", why);
