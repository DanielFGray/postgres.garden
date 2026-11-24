import { render } from "@solidjs/web";
import { FeedbackPanel } from "./FeedbackPanel";
import "./styles.css";

const container = document.getElementById("root");
if (container) {
  render(() => <FeedbackPanel />, container);
}
