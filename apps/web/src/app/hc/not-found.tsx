import { HelpCenterNotice } from "./[helpCenter]/HelpCenterViews";

export default function HelpCenterNotFound(): React.JSX.Element {
  return (
    <HelpCenterNotice
      title="Page not found"
      message="This help center or article does not exist, or it is no longer published."
    />
  );
}
