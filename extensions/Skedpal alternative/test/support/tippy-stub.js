export function createTippyStub() {
  const stub = {
    latest: null,
    get visible() { return stub.latest?.visible ?? false; },
    get content() { return stub.latest?.props.content; },
    create(reference, props) {
      const instance = {
        reference,
        props,
        visible: false,
        setProps(next) { Object.assign(props, next); },
        show() { instance.visible = true; },
        hide() { instance.visible = false; },
        destroy() {
          instance.hide();
          instance.destroyed = true;
        }
      };
      stub.latest = instance;
      return instance;
    }
  };
  return stub;
}
