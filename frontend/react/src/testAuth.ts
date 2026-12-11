// Test helper: signs in on the demo access screen with one of the demo profiles.
import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export async function signIn(user: UserEvent, identity: string) {
  await user.selectOptions(await screen.findByLabelText("Selecciona tu perfil"), identity);
  await user.click(screen.getByRole("button", { name: /Acceder/ }));
}
