// Every fact on the page lives here. Anything wrapped as fill('...') renders as a dashed
// placeholder; replace it with a plain string once the team has the real value.
export const fill = (text) => ({ fill: true, text })

export const team = {
  name: 'Orbital Railguns',
  conradId: fill('Conrad ID'),
  school: fill('School name, city'),
  category: fill('Conrad category'),
  season: fill('Season year'),
  email: fill('team email'),
}

// Each stage of the page is a stop on the flight. Distances are real astronomy.
export const stops = [
  { id: 'top', name: 'Low Earth orbit', km: 400 },
  { id: 'problem', name: 'Low Earth orbit', km: 400 },
  { id: 'rail', name: 'On the rail', km: 400 },
  { id: 'stats', name: 'Passing the Moon', km: 384400 },
  { id: 'innovators', name: 'Passing Mars, at closest', km: 54.6e6 },
  { id: 'log', name: 'Passing Jupiter, at closest', km: 588e6 },
  { id: 'questions', name: 'Passing Saturn, at closest', km: 1.2e9 },
  { id: 'submission', name: 'Passing Neptune, at closest', km: 4.3e9 },
]

// The stats slide. Put a number in value (e.g. value: 7.5) and it counts up on screen;
// leave fill() until the figure is calculated.
export const stats = [
  { value: fill('TBD'), unit: 'km/s', label: 'Speed the rail gives a rocket' },
  { value: fill('TBD'), unit: 'km', label: 'Length of the rail' },
  { value: fill('TBD'), unit: '%', label: 'Fuel saved on a deep-space launch' },
  { value: fill('TBD'), unit: 'per kg', label: 'Cost to send cargo onward' },
]

export const railParts = [
  { part: 'Power', what: 'Solar arrays on the station', value: fill('output to be sized') },
  { part: 'Storage', what: 'A bank that charges between shots', value: fill('capacity to be sized') },
  { part: 'Rail', what: 'Coils that pull the sled forward', value: fill('length to be set') },
  { part: 'Release', what: 'The rocket leaves the sled at speed', value: fill('exit speed to be set') },
]

export const innovators = [
  { name: fill('Innovator name'), role: fill('Role'), owns: fill('What they own on the project') },
  { name: fill('Innovator name'), role: fill('Role'), owns: fill('What they own on the project') },
  { name: fill('Innovator name'), role: fill('Role'), owns: fill('What they own on the project') },
  { name: fill('Innovator name'), role: fill('Role'), owns: fill('What they own on the project') },
]

export const mentor = { name: fill('Mentor name'), from: fill('Their institution'), helps: fill('What they advise on') }

// status: 'done' | 'now' | 'next'
export const log = [
  { when: fill('Date'), what: 'Launch from orbit, not the ground', status: 'done' },
  { when: fill('Date'), what: 'Energy and recoil maths', status: 'now' },
  { when: fill('Date'), what: 'Simulation of one launch', status: 'next' },
  { when: fill('Date'), what: 'Conrad submission', status: 'next' },
  { when: fill('Date'), what: 'Innovation Summit, if selected', status: 'next' },
]

export const questions = [
  { q: 'Where does the recoil go?', a: 'Every launch shoves the station backward, out of its orbit.' },
  { q: 'How big a pulse of power?', a: 'Arrays charge slowly; a launch spends it at once.' },
  { q: 'How long does a rail last?', a: 'Each shot heats and wears the rails.' },
  { q: 'How does a rocket reach the rail?', a: 'Docking a fuelled rocket is its own problem.' },
]

// url: '' renders the row as "link coming" instead of a dead link.
export const documents = [
  { name: 'Technical paper', url: '' },
  { name: 'Pitch deck', url: '' },
  { name: 'Pitch video', url: '' },
  { name: 'Engineering notebook', url: '' },
]
