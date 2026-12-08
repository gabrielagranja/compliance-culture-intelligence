// Test helper: signs in on the demo access screen with a fictitious identity.
import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export async function signIn(user: UserEvent, identity: string) {
  await user.selectOptions(await screen.findByLabelText("Identidad de demostración"), identity);
  await user.click(screen.getByRole("button", { name: /Acceder/ }));
}
