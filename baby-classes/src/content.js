// Wording taken from the original mybabytime.com website.

export const CONTACT = {
  phone: '07590 025253',
  phoneLink: '+447590025253',
  email: 'mail@mybabytime.co.uk',
  facebook: 'https://www.facebook.com/MyBabytime/',
  instagram: 'https://www.instagram.com/mybabytime/',
};

const PRICE_ONE = '£8 for 1 adult and 1 child. Additional adults and children over 12 months are £1 extra.';
const PRICE_TWO = '£8 for up to 2 adults and 1 baby. Additional children over 12 months are £1 extra.';
const NAPPING = 'The first part of the session is for free play and socialising with other parents, so it really doesn’t matter if you are running late or your little one is napping.';
const LIGHTS = 'An action packed sensory, music and movement class using lots of different props, puppets, instruments, bubbles, parachute and a light show.';
const NERVES = 'If you are feeling a little anxious about attending a new class then please don’t worry, as our friendly class leaders (who have all been in the same situation) will soon introduce themselves and the people around you.';
const SLEEP = 'If your baby sleeps for more than 25 minutes in the class, we will give you a comeback voucher to attend for free.';
const CRANAGE = 'Cranage Village Hall, Knutsford Road, Cranage, CW4 8EQ';
const NANTWICH = 'Nantwich Methodist Church, Hospital Street, Nantwich, CW5 5RP';
const ALSAGER = 'Alsager Civic, Lawton Road, Alsager';

/** Loaded into a new database once; organisers edit the timetable on the site after that. */
export const STARTING_TIMETABLE = [
  { day: 1, title: 'Cranage Boogietime Toddlers', doors: '09:30', starts: '09:50', ends: '10:35', location: CRANAGE,
    age_range: 'Confident walking to school age', price: PRICE_ONE, description: `${LIGHTS}\n\nRefreshments are served from 9.30am. ${NAPPING}` },
  { day: 1, title: 'Cranage Boogietime Baby', doors: '11:00', starts: '11:25', ends: '12:10', location: CRANAGE,
    age_range: '6 weeks to walking', price: PRICE_ONE, description: `${LIGHTS}\n\nRefreshments are served from 11am. ${NAPPING}` },
  { day: 2, title: 'Elworth Boogietime Mixed Ages', doors: '10:00', starts: '10:15', ends: '11:05', location: 'Elworth Cricket Club, London Road, Sandbach',
    age_range: '4 months to school age', price: '£8 for 1 adult and 1 child. Additional children over 12 months are £1 extra.', description: `${LIGHTS}\n\nRefreshments are served from 10am. ${NAPPING}` },
  { day: 3, title: 'Nantwich Boogietime Toddlers', doors: '09:30', starts: '09:50', ends: '10:40', location: NANTWICH,
    age_range: 'Confident walkers', price: PRICE_TWO, description: `${LIGHTS}\n\nYounger siblings may also attend, so it’s ideal if you have more than one pre-school child. Prams and pushchairs may be stored in the side room.` },
  { day: 3, title: 'Nantwich Boogietime Baby', doors: '11:00', starts: '11:10', ends: '12:00', location: NANTWICH,
    age_range: 'Birth to confident walking', price: PRICE_TWO, description: `${LIGHTS}\n\nYou are free to feed your baby at any time during and after the class. Prams and pushchairs may be stored in the side room. ${SLEEP}` },
  { day: 4, title: 'Cranage Boogietime Mixed Ages', doors: '09:30', starts: '10:00', ends: '10:50', location: CRANAGE,
    age_range: '4 months to school age', price: PRICE_TWO, description: `${LIGHTS}\n\nRefreshments are served from 9.30am. ${NAPPING}` },
  { day: 5, title: 'Alsager Boogietime Toddlers', doors: '09:50', starts: '10:15', ends: '11:00', location: ALSAGER,
    age_range: 'Confident walkers up to 5 years', price: PRICE_TWO, description: `${LIGHTS}\n\nSelf-serve refreshments are available when you arrive. ${NERVES}` },
  { day: 5, title: 'Alsager Boogietime Baby', doors: '11:00', starts: '11:15', ends: '12:00', location: ALSAGER,
    age_range: 'Birth to confident walking', price: PRICE_TWO, description: `${LIGHTS}\n\nSelf-serve refreshments are available when you arrive. ${NERVES} ${SLEEP}` },
];
