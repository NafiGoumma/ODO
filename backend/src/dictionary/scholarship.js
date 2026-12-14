// Burs puanlaması için öğrenci bilgi seçenekleri
module.exports = {
  familyStatus: {
    together: 'Anne ve baba sağ, birlikte', divorced: 'Anne ve baba ayrı / boşanmış', one_deceased: 'Anne veya baba vefat etmiş',
    both_deceased: 'Anne ve baba vefat etmiş', state_care: 'Devlet korumasında yetişmiş',
  },
  dormType: { state: 'KYK / devlet yurdu', private: 'Özel yurt' },
  incomeStatus: {
    none: 'Burs almıyor, çalışmıyor', kyk_loan: 'Yalnızca KYK öğrenim kredisi', part_time: 'Kısmi zamanlı çalışıyor',
    grant: 'Karşılıksız burs alıyor', full_time: 'Tam zamanlı çalışıyor',
  },
};
