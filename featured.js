// Patient quotes NeighborHealth already publishes, word for word, on
// neighborhealth.com/en/care-and-services/programs/recovery-programs/
// They are kept here, not in the Google Form. Remove a line to take a quote off the page.
window.FEATURED = [
  { name: 'Craig', photo: '2025-03-25-NeighborHealth_0074.jpg', story: 'The NeighborHealth team has changed my life. Their harm reduction model is a kinder approach that builds trust. They treat people with addiction not addictions in people.' },
  { name: 'Jackie', photo: '2025-03-25-NeighborHealth_0194.jpg', story: 'I’ve been coming here for three years because the team is qualified and kind. Since everyone has a different journey, they take the time to get to know you and encourage you. Tell them Jackie said to call.' },
  { name: 'Brian', photo: '2025-04-10-NeighborHealth_0236.jpg', story: 'Everyday you stay sober is a battle. The team at NeighborHealth has made my recovery much easier and less stressful. They’re real people who care about you and are here to help.' },
  { name: 'Maria', photo: '2025-04-10-NeighborHealth_0419.jpg', story: 'To me, recovery is learning to love yourself. Recovery means finally being at peace with my life and knowing that I own it. I can now make the decision to live my purpose and let people know that they are worth living in peace too.' }
].map(s => ({ ...s, photo: 'https://www.neighborhealth.com/wp-content/uploads/2025/08/' + s.photo }));
