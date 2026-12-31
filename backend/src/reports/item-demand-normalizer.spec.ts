import {
  cleanCanonicalItemName,
  generateItemGroupingKey,
  areItemsEquivalent,
} from './item-demand-normalizer';

describe('Item Demand Normalizer', () => {
  describe('User exact examples: Simple Desk variations', () => {
    const variations = [
      'مكتب خشب موديل سمبل مع ملحق جانبي (يمين-يسار) كما بالرسم',
      'مكتب خشب موديل سمبل مع ملحق جانبي (يمين-يسار)',
      'مكتب خشب موديل سمبل مع ملحق جانبي يسار',
      'مكتب خشب موديل سمبل مع ملحق جانبي يمين',
      'مكتب خشب موديل سمبل مع ملحق جانبي (يمين-يسار) كما بالرسم المرسل',
      'مكتب خشب موديل سمبل مع ملحق جانبي (يمين - يسار ) كما بالرسم المرسل',
      'مكتب خشب موديل سمبل مع ملحق جانبي كما بالرسم المرسل',
    ];

    it('should normalize all variations of simple desk to the same grouping key', () => {
      const baseKey = generateItemGroupingKey(variations[0]);
      expect(baseKey).toBeDefined();

      for (let i = 1; i < variations.length; i++) {
        const key = generateItemGroupingKey(variations[i]);
        expect(key).toBe(baseKey);
        expect(areItemsEquivalent(variations[0], variations[i])).toBe(true);
      }
    });

    it('should generate a clean canonical display name without noise', () => {
      const cleaned = cleanCanonicalItemName(variations[0]);
      expect(cleaned).toContain('مكتب موديل سمبل مع ملحق جانبي');
      expect(cleaned).not.toContain('كما بالرسم');
      expect(cleaned).not.toContain('يمين');
      expect(cleaned).not.toContain('يسار');
    });
  });

  describe('Transliteration handling: سمبل vs سيمبل', () => {
    it('should equate سمبل and سيمبل', () => {
      const name1 = 'مكتب موديل سمبل مع ملحق';
      const name2 = 'مكتب موديل سيمبل مع ملحق';
      expect(areItemsEquivalent(name1, name2)).toBe(true);
      expect(generateItemGroupingKey(name1)).toBe(generateItemGroupingKey(name2));
    });
  });

  describe('Protected Model Suffixes: كراتوس vs كراتوس S vs كراتوس GS', () => {
    it('should NEVER merge كراتوس with كراتوس S or كراتوس GS', () => {
      const keyBase = generateItemGroupingKey('كراتوس');
      const keyS = generateItemGroupingKey('كراتوس S');
      const keyGS = generateItemGroupingKey('كراتوس GS');

      expect(keyBase).not.toBe(keyS);
      expect(keyBase).not.toBe(keyGS);
      expect(keyS).not.toBe(keyGS);

      expect(areItemsEquivalent('كراتوس', 'كراتوس S')).toBe(false);
      expect(areItemsEquivalent('كراتوس', 'كراتوس GS')).toBe(false);
      expect(areItemsEquivalent('كراتوس S', 'كراتوس GS')).toBe(false);
    });

    it('should merge variations of كراتوس S together', () => {
      const item1 = 'كراتوس S يمين';
      const item2 = 'كراتوس S يسار كما بالرسم';
      const item3 = 'كراتوس S (يمين-يسار) حسب المخطط';

      expect(areItemsEquivalent(item1, item2)).toBe(true);
      expect(areItemsEquivalent(item1, item3)).toBe(true);
    });

    it('should merge variations of كراتوس GS together', () => {
      const item1 = 'كراتوس GS جهة اليمين';
      const item2 = 'كراتوس GS جهة اليسار كما بالرسم المرسل';

      expect(areItemsEquivalent(item1, item2)).toBe(true);
    });
  });

  describe('Word order invariance', () => {
    it('should match products even if words are in different order', () => {
      const item1 = 'طاولة اجتماع خشب موديل سمبل';
      const item2 = 'طاولة خشب اجتماع موديل سمبل';

      expect(areItemsEquivalent(item1, item2)).toBe(true);
    });
  });

  describe('User exact examples: Semina Desk variations', () => {
    const baseDesk = 'مكتب موديل سمينا مع ملحق جانبي';
    const variations = [
      'مكتب موديل سمينا مع ملحق جانبي والسطح به علبه تمرير اسلاك و الصور',
      'مكتب موديل سمينا مع ملحق جانبي بالمنتصف',
      'مكتب موديل سمينا مع ملحق',
      'مكتب موديل سمينا مع ملحق جانبي و السطح منتصف السطح اعلي الملحق',
      'مكتب موديل سمينا مع ملحق جانبي كماب الصوره المرفقه',
    ];

    it('should equate all variations to base Semina desk with side extension', () => {
      for (const variation of variations) {
        expect(areItemsEquivalent(baseDesk, variation)).toBe(true);
      }
    });

    it('should clean all variations to the canonical display name', () => {
      for (const variation of variations) {
        expect(cleanCanonicalItemName(variation)).toBe(baseDesk);
      }
    });
  });
});

