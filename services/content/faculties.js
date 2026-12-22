// Faculties that MIU Events can publish as. The project had no faculty records, so this list is the
// single source: edit names here, and add a logo path (under /public) when a faculty logo is available.
// Content published as a faculty without a logo shows the MIU logo with the faculty name.
const MIU_LOGO = 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png';
const { faculties: studentFaculties } = require('../../public/assets/js/student-fields');
const faculties = Object.freeze(studentFaculties.map(faculty => Object.freeze({ ...faculty, image: '' })));

const facultyByKey = key => faculties.find(faculty => faculty.key === key) || null;
const publicFaculties = () => faculties.map(({ key, name, image }) => ({ key, name, image: image || MIU_LOGO, hasLogo: Boolean(image) }));

module.exports = { faculties, facultyByKey, publicFaculties, MIU_LOGO };
