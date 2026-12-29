import { settingLevels } from './advancedSettings.js';

const groups = {
  'render-settings': [
    ['scale', 'Render Scale', ['50%', '65%', '80%', '100%', '125% Ultra+']],
    ['texture', 'Texture Resolution', ['128 px', '256 px', '512 px', '1024 px', 'Original (Full)']],
    ['shadows', 'Shadows & AO', ['Off', 'Low', 'Medium', 'High', 'Ultra']],
    ['haze', 'SSGI, Contact Shadows & Haze', ['Off', 'On']],
    ['mirror', 'Planar Reflections', ['Off', 'Medium', 'High']],
    ['fps', 'FPS Counter'],
  ],
  'nature-settings': [
    ['flora', 'Grass & Flowers', ['Off', 'Standard', 'Full']],
    ['canopy', 'Trees & 3D Canopy', ['Simple', 'Standard', 'Ultra 3D']],
    ['water', 'Water, Breakers & Refraction', ['Basic', 'Standard', 'Full 3D']],
  ],
  'city-settings': [
    ['people', 'People & Crowds'],
    ['carriages', 'Carriages & Chariots'],
    ['ships', 'Ships & Fleet'],
  ],
};

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

export default function advancedControls(change) {
  const small = window.matchMedia('(pointer: coarse)');
  const updates = [];
  function linkSwitch(control, name) {
    const enabled = name !== 'fps';
    control.type = 'button';
    control.setAttribute('role', 'switch');
    control.onclick = () => {
      const next = control.getAttribute('aria-checked') !== 'true';
      change(name, next === enabled ? undefined : next);
    };
    updates.push((settings) => {
      const active = settings[name] ?? enabled;
      control.setAttribute('aria-checked', String(active));
      control.textContent = active ? 'On' : 'Off';
    });
  }
  function add(group, [name, title, labels]) {
    const row = element('div');
    row.className = 'setting-row';
    const label = element('label', title);
    label.htmlFor = `setting-${name}`;
    row.append(label);
    group.append(row);

    const control = element(labels ? 'select' : 'button');
    control.id = label.htmlFor;
    control.dataset.setting = name;
    control.setAttribute('aria-label', title);
    if (!labels) {
      linkSwitch(control, name);
      row.append(control);
      return;
    }

    const field = element('div');
    field.className = 'setting-choice';
    const values = name === 'haze' ? [false, true] : settingLevels[name];
    control.add(new Option('Auto', ''));
    values.forEach((value, i) => control.add(new Option(labels[i], String(value))));
    const ultra = name === 'scale' ? control.lastElementChild : null;
    control.onchange = () => change(name, values[control.selectedIndex - 1]);
    updates.push((settings) => {
      let value = settings[name];
      if (ultra) {
        if (small.matches) {
          ultra.remove();
          if (value === 125) value = 100;
        } else if (!ultra.parentNode) control.add(ultra);
      }
      control.value = value == null ? '' : String(value);
      field.classList.toggle('overridden', value != null);
    });
    field.append(control);
    row.append(field);
  }

  for (const [id, entries] of Object.entries(groups)) {
    const group = document.getElementById(id);
    entries.forEach((entry) => add(group, entry));
  }
  linkSwitch(document.getElementById('performance-fps'), 'fps');
  return (settings) => updates.forEach((update) => update(settings));
}
