export const roles = {
  super_admin: ["Super Admin", "System overview"],
  admin: ["Office Admin", "College operations"],
  hod: ["Head of Department", "Department overview"],
  faculty: ["Faculty", "Teaching overview"],
  student: ["Student", "My studies"],
  accountant: ["Accountant", "Finance overview"],
  parent: ["Parent", "Family overview"],
};
export const label = (s) => s[0].toUpperCase() + s.slice(1);
