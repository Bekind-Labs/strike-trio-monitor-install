import { buzz } from "../../design/haptics";

// A tap that lands on the R1 gives its short buzz (#200039836), before what it does. then may be absent: an
// acceptance link the browser follows.
export const tapped =
  <A extends unknown[]>(then: ((...args: A) => void) | undefined) =>
  (...args: A) => {
    buzz("tick");
    then?.(...args);
  };
