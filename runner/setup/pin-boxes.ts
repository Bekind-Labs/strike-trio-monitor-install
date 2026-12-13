// The four PIN boxes on the setup page's REMOTE section (#200040231, Heewon's preview feedback): a digit typed fills its
// box and moves to the next, Backspace in an empty box goes back to the one before, a pasted PIN fills all four. The
// boxes fill the form's one hidden pin, and the form sends only once it holds four digits — the runner checks again.
// It is written into the page's script as it is (setup-page.ts), so it reaches for nothing outside itself.
export function wirePinBoxes(doc: Document): void {
  for (const form of doc.querySelectorAll<HTMLFormElement>('form[action="/setup/remote-pin"]')) {
    const boxes = [...form.querySelectorAll<HTMLInputElement>(".pin-box")];
    const pin = form.querySelector<HTMLInputElement>('input[name="pin"]');
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const full = () => /^[0-9]{4}$/.test(pin?.value ?? "");
    const update = () => {
      if (pin) pin.value = boxes.map((box) => box.value).join("");
      if (button) button.disabled = !full();
    };
    // Digits from this box on, one per box; then the box after the last one filled.
    const fill = (from: number, digits: string) => {
      const taken = digits.slice(0, boxes.length - from).split("");
      taken.forEach((digit, i) => (boxes[from + i].value = digit));
      update();
      boxes[Math.min(from + taken.length, boxes.length - 1)].focus();
    };
    boxes.forEach((box, i) => {
      box.addEventListener("input", () => {
        const digits = box.value.replace(/[^0-9]/g, "");
        box.value = "";
        if (digits) fill(i, digits);
        else update();
      });
      box.addEventListener("keydown", (event) => {
        if (event.key !== "Backspace" || box.value !== "" || i === 0) return;
        event.preventDefault();
        boxes[i - 1].value = "";
        boxes[i - 1].focus();
        update();
      });
      box.addEventListener("paste", (event) => {
        event.preventDefault();
        const digits = (event.clipboardData?.getData("text") ?? "").replace(/[^0-9]/g, "");
        if (digits) fill(i, digits);
      });
    });
    form.addEventListener("submit", (event) => {
      if (!full()) event.preventDefault();
    });
  }
}

export const PIN_BOXES = `(${wirePinBoxes.toString()})(document);`;
