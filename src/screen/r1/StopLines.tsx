// The line above a stop's answers on the R1 (#200040058, #200040062): a refusal to try again after, or what the Mac
// says about an answer it already had.
export const StopLines = ({ refusal, note }: { refusal: string | null; note: string | null }) => (
  <>
    {refusal && (
      <p className="r1-refusal" role="alert">
        {refusal}
      </p>
    )}
    {note && (
      <p className="r1-refusal" role="status">
        {note}
      </p>
    )}
  </>
);
